import { useState, useEffect } from "react";
import { useLoaderData, useSubmit, useActionData } from "react-router";
import db from "../../db.server";

// ==========================================
// 1. LOADER (მონაცემების წამოღება ბაზიდან)
// ==========================================
export async function loader() {
  try {
    const vendors = await db.vendor.findMany({ orderBy: { id: "asc" } });
    const vendorProducts = await db.vendorProduct.findMany();
    return { vendors, vendorProducts };
  } catch (error) {
    return { vendors: [], vendorProducts: [] };
  }
}

// ==========================================
// 2. ACTION (მონაცემების მუდმივი შენახვა ბაზაში)
// ==========================================
export async function action({ request }) {
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "register") {
    const name = formData.get("name");
    const email = formData.get("email");
    const password = formData.get("password");
    const existing = await db.vendor.findUnique({ where: { email } });
    if (existing) return { error: "ეს ელ-ფოსტა უკვე დაკავებულია!" };
    await db.vendor.create({ data: { name, email, password, isApproved: false, taxStatus: "fizikuri" } });
    return { success: "მოთხოვნა გაიგზავნა! დაელოდეთ ადმინის დასტურს." };
  }

  if (intent === "login") {
    const email = formData.get("email");
    const password = formData.get("password");
    if (email === "admin@shopify.com" && password === "admin123") {
      return { user: { name: "მთავარი ადმინი", isAdmin: true } };
    }
    const vendor = await db.vendor.findFirst({ where: { email, password } });
    if (!vendor) return { error: "მონაცემები არასწორია!" };
    if (!vendor.isApproved) return { error: "თქვენი მოთხოვნა ჯერ არ არის დამტკიცებული!" };
    return { user: { id: vendor.id, name: vendor.name, email: vendor.email, isAdmin: false } };
  }

  if (intent === "approve_vendor") {
    const vendorId = Number(formData.get("vendorId"));
    await db.vendor.update({ where: { id: vendorId }, data: { isApproved: true } });
    return { success: "მერჩი წარმატებით გააქტიურდა!" };
  }

  if (intent === "delete_vendor") {
    const vendorId = Number(formData.get("vendorId"));
    await db.vendorProduct.deleteMany({ where: { vendorId } });
    await db.vendor.delete({ where: { id: vendorId } });
    return { success: "მერჩი წარმატებით წაიშალა!" };
  }

  if (intent === "update_tax_status") {
    const vendorId = Number(formData.get("vendorId"));
    const taxStatus = formData.get("taxStatus");
    await db.vendor.update({
      where: { id: vendorId },
      data: { taxStatus }
    });
    return { success: "საგადასახადო სტატუსი წარმატებით განახლდა ბაზაში!" };
  }

  if (intent === "edit_vendor_details") {
    const vendorId = Number(formData.get("vendorId"));
    const name = formData.get("name");
    const email = formData.get("email");
    const password = formData.get("password");
    try {
      await db.vendor.update({
        where: { id: vendorId },
        data: { name, email, password }
      });
      return { success: "მერჩანტის მონაცემები წარმატებით განახლდა ბაზაში!" };
    } catch(e) {
      return { error: "შეცდომა განახლებისას. შესაძლოა ეს იმეილი უკვე დაკავებულია." };
    }
  }

  // === 🎨 ACTION პროფილის განახლებისთვის ===
  if (intent === "update_profile") {
    const vendorId = Number(formData.get("vendorId"));
    const logo = formData.get("logo") || "";
    const description = formData.get("description") || "";
    
    await db.vendor.update({
      where: { id: vendorId },
      data: { logo, description }
    });
    return { success: "პროფილის მონაცემები წარმატებით განახლდა ბაზაში!" };
  }

  // === 🚀 ACTION სრულყოფილი პროდუქტის შექმნისთვის ===
  if (intent === "create_shopify_product") {
    const vendorId = Number(formData.get("vendorId"));
    const title = formData.get("title");
    const description = formData.get("description");
    const price = formData.get("price");
    const sku = formData.get("sku");
    const inventoryQty = formData.get("inventoryQty");
    const vendorMargin = formData.get("vendorMargin") || "0";
    const urlHandle = formData.get("urlHandle") || "";
    const variantsJson = formData.get("variants") || "[]";

    const randomSeed = Math.floor(Math.random() * 999999);
    const generatedProductId = `shopify_prod_${Date.now()}_${randomSeed}`;
    const generatedShopifyId = `shopify_uid_${Date.now()}_${randomSeed}`;

    try {
      const newProduct = await db.vendorProduct.create({
        data: {
          vendorId,
          productId: generatedProductId,
          title: `${title} (+₾${vendorMargin} მარჟა)`,
          shopifyId: generatedShopifyId
        }
      });
      return { success: `პროდუქტი "${title}" წარმატებით მომზადდა სინქრონიზაციისთვის!`, newProduct };
    } catch (e) {
      return { error: "შეცდომა სრულყოფილი პროდუქტის ბაზაში რეგისტრაციისას." };
    }
  }

  return null;
}

// ==========================================
// 3. MAIN APP COMPONENT
// ==========================================
export default function App() {
  const loaderData = useLoaderData();
  const actionData = useActionData();
  const submit = useSubmit();

  const vendorsList = loaderData?.vendors || [];
  const [allVendorProducts, setAllVendorProducts] = useState([]);
  
  const [screen, setScreen] = useState("login");
  const [activeTab, setActiveTab] = useState("dashboard"); 
  const [adminTab, setAdminTab] = useState("vendors"); 
  const [currentUser, setCurrentUser] = useState(null);

  // ფორმების ველები
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState(""); 

  // === ✨ სთეითები სრულყოფილი პროდუქტის ფორმისთვის ===
  const [prodTitle, setProdTitle] = useState("");
  const [prodDesc, setProdDesc] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [prodSku, setProdSku] = useState("");
  const [prodQty, setProdQty] = useState("10");
  const [prodMargin, setProdMargin] = useState("15");
  const [prodUrlHandle, setProdUrlHandle] = useState("");
  
  const [productImages, setProductImages] = useState([]);
  const [variants, setVariants] = useState([]);
  const [varSize, setVarSize] = useState("M");
  const [varColor, setVarColor] = useState("შავი");

  // მერჩანტის ბრენდის პარამეტრები
  const [vendorLogo, setVendorLogo] = useState("https://via.placeholder.com/80");
  const [vendorDesc, setVendorDesc] = useState("ჩემი პრემიუმ ტანსაცმლის ბრენდი");
  const [ibanInput, setIbanInput] = useState("");

  // შეკვეთების კალენდარული ფილტრები
  const [orderStartDate, setOrderStartDate] = useState("");
  const [orderEndDate, setOrderEndDate] = useState("");

  // შეტყობინებები
  const [localError, setLocalError] = useState("");
  const [localSuccess, setLocalSuccess] = useState("");

  // 📝 ედიტირების რეჟიმის სთეითები ადმინისთვის
  const [editingVendorId, setEditingVendorId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPassword, setEditPassword] = useState("");

  // სატესტო დინამიური შეკვეთები
  const [mockOrders, setMockOrders] = useState([
    { id: "#1024", title: 'მაისური "დედა"', base: 45.00, margin: 15.00, date: "2026-06-02", vendorId: 1 },
    { id: "#1025", title: 'ჰუდი "სამშობლო"', base: 80.00, margin: 20.00, date: "2026-06-05", vendorId: 1 },
    { id: "#1026", title: 'ჩანთა "თავისუფლება"', base: 30.00, margin: 12.00, date: "2026-07-16", vendorId: 2 },
    { id: "#1027", title: 'ჰუდი "გენიოსი"', base: 80.00, margin: 25.00, date: "2026-07-28", vendorId: 1 },
  ]);

  // სატესტო პეიაუთები
  const [payoutRequests, setPayoutRequests] = useState([
    { id: 1, vendorName: "GeoPrints", amount: 60.00, taxType: "fizikuri", status: "⏳ ელოდება" },
    { id: 2, vendorName: "Tbilisi Hoodies", amount: 12.00, taxType: "mcire", status: "⏳ ელოდება" }
  ]);

  useEffect(() => {
    if (loaderData?.vendorProducts) setAllVendorProducts(loaderData.vendorProducts);
  }, [loaderData]);

  // მონაცემების წამოღება ბაზიდან ავტორიზაციისას (ლოგო და აღწერა)
  useEffect(() => {
    if (currentUser) {
      const dbVendor = vendorsList.find(v => v.id === currentUser.id);
      if (dbVendor) {
        if (dbVendor.logo) setVendorLogo(dbVendor.logo);
        if (dbVendor.description) setVendorDesc(dbVendor.description);
      }
    }
  }, [currentUser, vendorsList]);

  useEffect(() => {
    if (actionData?.user) {
      setCurrentUser(actionData.user);
      setScreen(actionData.user.isAdmin ? "admin_panel" : "vendor_dashboard");
    }
    if (actionData?.error) { setLocalError(actionData.error); setLocalSuccess(""); }
    if (actionData?.success) {
      setLocalSuccess(actionData.success);
      setLocalError("");
    }
  }, [actionData]);

  // საგადასახადო გამოთვლის ფორმულა
  const calculateNetPayout = (grossAmount, taxType) => {
    if (taxType === "mcire") {
      const tax = grossAmount * 0.01;
      return { tax, net: grossAmount - tax, details: "1% დაკავება (მცირე მეწარმე)" };
    }
    if (taxType === "shps") {
      const tax = grossAmount * 0.18;
      return { tax, net: grossAmount - tax, details: "18% დღგ (შპს)" };
    }
    const incomeTax = grossAmount * 0.20;
    const pensionTax = grossAmount * 0.04;
    const totalTax = incomeTax + pensionTax;
    return { tax: totalTax, net: grossAmount - totalTax, details: "20% საშემოსავლო + 4% საპენსიო (24%)" };
  };

  const handleLoginSubmit = (e) => {
    e.preventDefault();
    submit({ intent: "login", email, password }, { method: "post" });
  };

  const handleRegisterSubmit = (e) => {
    e.preventDefault();
    submit({ intent: "register", name, email, password }, { method: "post" });
    setScreen("login");
  };

  // 🛠️ მრავალჯერადი ფოტოების წაკითხვის ფუნქცია
  const handleMultipleImages = (e) => {
    const files = Array.from(e.target.files);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onloadend = () => setProductImages(prev => [...prev, reader.result]);
      reader.readAsDataURL(file);
    });
  };

  // 🛠️ ვარიაციის დინამიური დამატება მასივში
  const addVariantRow = () => {
    if(varSize && varColor) {
      setVariants([...variants, { size: varSize, color: varColor, price: prodPrice || "0" }]);
      setVarSize("");
      setVarColor("");
    }
  };

  // 🛠️ ვარიაციის ამოშლა სიიდან
  const removeVariantRow = (index) => {
    setVariants(variants.filter((_, i) => i !== index));
  };

  // 🛠️ სრულყოფილი პროდუქტის გაგზავნის დამუშავება
  const handleFullProductSubmit = (e) => {
    e.preventDefault();
    if (!prodTitle) return;

    submit({
      intent: "create_shopify_product",
      vendorId: currentUser?.id || "",
      title: prodTitle,
      description: prodDesc,
      price: prodPrice,
      sku: prodSku,
      inventoryQty: prodQty,
      vendorMargin: prodMargin,
      urlHandle: prodUrlHandle,
      variants: JSON.stringify(variants)
    }, { method: "post" });

    // ფორმის გასუფთავება
    setProdTitle("");
    setProdDesc("");
    setProdPrice("");
    setProdSku("");
    setProdQty("10");
    setProdUrlHandle("");
    setVariants([]);
    setProductImages([]);
  };

  const handleTaxStatusChange = (vendorId, newStatus) => {
    submit({ intent: "update_tax_status", vendorId, taxStatus: newStatus }, { method: "post" });
  };

  const saveVendorEdit = (vendorId) => {
    submit({ intent: "edit_vendor_details", vendorId, name: editName, email: editEmail, password: editPassword }, { method: "post" });
    setEditingVendorId(null);
  };

  // კომპიუტერიდან ფოტოს ატვირთვის ფუნქცია (Base64 Preview)
  const handleLocalPhotoUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setVendorLogo(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  // 💾 პროფილის ბაზაში შენახვის ფუნქცია
  const saveProfile = () => {
    submit({
      intent: "update_profile",
      vendorId: currentUser.id,
      logo: vendorLogo,
      description: vendorDesc
    }, { method: "post" });
  };

  const currentVendorTaxStatus = vendorsList.find(v => v.id === currentUser?.id)?.taxStatus || "fizikuri";

  const filteredOrders = mockOrders.filter(o => {
    if (screen === "vendor_dashboard" && o.vendorId !== currentUser?.id) return false;
    if (orderStartDate && o.date < orderStartDate) return false;
    if (orderEndDate && o.date > orderEndDate) return false;
    return true;
  });

  const totalSalesSum = filteredOrders.reduce((sum, o) => sum + (o.base + o.margin), 0);
  const totalVendorGross = filteredOrders.reduce((sum, o) => sum + o.margin, 0);
  const financialCalculations = calculateNetPayout(totalVendorGross, currentVendorTaxStatus);

  // კონკრეტულად ამ მერჩანტის პროდუქტების სია ბაზიდან
  const myProductsList = allVendorProducts.filter(p => p.vendorId === currentUser?.id);

  return (
    <div style={{ fontFamily: "sans-serif", padding: "20px", background: "#f1f2f4", minHeight: "100vh", color: "#333" }}>
      
      {localError && <div style={{ color: "white", background: "#c5221f", padding: "12px", borderRadius: "5px", marginBottom: "15px", textAlign: "center" }}>{localError}</div>}
      {localSuccess && <div style={{ color: "white", background: "#137333", padding: "12px", borderRadius: "5px", marginBottom: "15px", textAlign: "center" }}>{localSuccess}</div>}

      {/* LOGIN SCREEN */}
      {screen === "login" && (
        <div style={{ maxWidth: "400px", margin: "80px auto", background: "white", padding: "30px", borderRadius: "10px", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }}>
          <h2 style={{ textAlign: "center", marginBottom: "20px" }}>მერჩენტ პლატფორმა</h2>
          <form onSubmit={handleLoginSubmit}>
            <input type="email" placeholder="ელ-ფოსტა" onChange={e => setEmail(e.target.value)} style={{ width: "100%", padding: "10px", marginBottom: "15px", borderRadius: "5px", border: "1px solid #ccc" }} required />
            <input type="password" placeholder="პაროლი" onChange={e => setPassword(e.target.value)} style={{ width: "100%", padding: "10px", marginBottom: "20px", borderRadius: "5px", border: "1px solid #ccc" }} required />
            <button type="submit" style={{ width: "100%", padding: "12px", background: "#008060", color: "white", border: "none", borderRadius: "5px", cursor: "pointer", fontWeight: "bold" }}>შესვლა</button>
          </form>
          <p style={{ textAlign: "center", marginTop: "15px" }}>არ გაქვს ექაუნთი? <span onClick={() => { setName(""); setScreen("register"); }} style={{ color: "#008060", cursor: "pointer" }}>რეგისტრაცია</span></p>
        </div>
      )}

      {/* REGISTER SCREEN */}
      {screen === "register" && (
        <div style={{ maxWidth: "400px", margin: "80px auto", background: "white", padding: "30px", borderRadius: "10px", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }}>
          <h2 style={{ textAlign: "center", marginBottom: "20px" }}>რეგისტრაცია</h2>
          <form onSubmit={handleRegisterSubmit}>
            <input type="text" placeholder="ბრენდის სახელი" onChange={e => setName(e.target.value)} style={{ width: "100%", padding: "10px", marginBottom: "15px", borderRadius: "5px", border: "1px solid #ccc" }} required />
            <input type="email" placeholder="ელ-ფოსტა" onChange={e => setEmail(e.target.value)} style={{ width: "100%", padding: "10px", marginBottom: "15px", borderRadius: "5px", border: "1px solid #ccc" }} required />
            <input type="password" placeholder="პაროლი" onChange={e => setPassword(e.target.value)} style={{ width: "100%", padding: "10px", marginBottom: "20px", borderRadius: "5px", border: "1px solid #ccc" }} required />
            <button type="submit" style={{ width: "100%", padding: "12px", background: "#2c6ecb", color: "white", border: "none", borderRadius: "5px", cursor: "pointer" }}>რეგისტრაციის მოთხოვნა</button>
          </form>
        </div>
      )}

      {/* 🛡️ ADMIN PANEL */}
      {screen === "admin_panel" && (
        <div style={{ maxWidth: "1100px", margin: "0 auto", background: "white", padding: "30px", borderRadius: "10px", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "2px solid #eee", paddingBottom: "15px", marginBottom: "20px" }}>
            <h2>🛡️ მთავარი ადმინისტრატორი</h2>
            <button onClick={() => { setCurrentUser(null); setScreen("login"); }} style={{ padding: "8px 15px", background: "#d92d20", color: "white", border: "none", borderRadius: "5px" }}>გამოსვლა</button>
          </div>

          <div style={{ display: "flex", gap: "10px", marginBottom: "20px" }}>
            <button onClick={() => setAdminTab("vendors")} style={{ padding: "8px 16px", background: adminTab === "vendors" ? "#2c6ecb" : "#f1f2f4", color: adminTab === "vendors" ? "white" : "#333", border: "none", borderRadius: "4px", cursor: "pointer" }}>👥 მერჩანტების მართვა</button>
            <button onClick={() => setAdminTab("payouts")} style={{ padding: "8px 16px", background: adminTab === "payouts" ? "#2c6ecb" : "#f1f2f4", color: adminTab === "payouts" ? "white" : "#333", border: "none", borderRadius: "4px", cursor: "pointer" }}>💰 Payout მოთხოვნები ({payoutRequests.filter(r=>r.status.includes("⏳")).length})</button>
          </div>

          {adminTab === "vendors" && (
            <>
              <h3>მერჩანტების სია და საგადასახადო სტატუსები:</h3>
              <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "15px" }}>
                <thead>
                  <tr style={{ background: "#f8f9fa", textAlign: "left", borderBottom: "2px solid #ddd" }}>
                    <th style={{ padding: "12px" }}>ბრენდის ინფორმაცია</th>
                    <th style={{ padding: "12px" }}>საგადასახადო სტატუსი</th>
                    <th style={{ padding: "12px", textAlign: "right" }}>მოქმედება</th>
                  </tr>
                </thead>
                <tbody>
                  {vendorsList.map(v => (
                    <tr key={v.id} style={{ borderBottom: "1px solid #eee" }}>
                      <td style={{ padding: "12px" }}>
                        {editingVendorId === v.id ? (
                          <div style={{ display: "grid", gap: "5px", maxWidth: "250px" }}>
                            <input type="text" value={editName} onChange={e => setEditName(e.target.value)} style={{ padding: "4px" }} placeholder="სახელი" />
                            <input type="email" value={editEmail} onChange={e => setEditEmail(e.target.value)} style={{ padding: "4px" }} placeholder="იმეილი" />
                            <input type="text" value={editPassword} onChange={e => setEditPassword(e.target.value)} style={{ padding: "4px" }} placeholder="პაროლი" />
                          </div>
                        ) : (
                          <div>
                            <strong>{v.name}</strong> <span style={{ fontSize: "12px", color: "#777" }}>({v.email})</span>
                            <div style={{ fontSize: "11px", color: "#999" }}>პაროლი: {v.password} | სტატუსი: {v.isApproved ? "აქტიური" : "⏳ მოლოდინი"}</div>
                          </div>
                        )}
                      </td>
                      
                      <td style={{ padding: "12px" }}>
                        <select 
                          value={v.taxStatus || "fizikuri"} 
                          onChange={(e) => handleTaxStatusChange(v.id, e.target.value)}
                          style={{ padding: "6px", borderRadius: "4px", border: "1px solid #ccc", background: "white" }}
                        >
                          <option value="mcire">💼 მცირე მეწარმე (1%)</option>
                          <option value="fizikuri">🧍 ფიზიკური პირი (24%)</option>
                          <option value="shps">🏢 შპს (18% დღგ)</option>
                        </select>
                      </td>

                      <td style={{ padding: "12px", textAlign: "right" }}>
                        {editingVendorId === v.id ? (
                          <>
                            <button onClick={() => saveVendorEdit(v.id)} style={{ padding: "5px 10px", background: "#137333", color: "white", border: "none", marginRight: "5px", borderRadius: "3px", cursor: "pointer" }}>შენახვა</button>
                            <button onClick={() => setEditingVendorId(null)} style={{ padding: "5px 10px", background: "#5c5f62", color: "white", border: "none", borderRadius: "3px", cursor: "pointer" }}>გაუქმება</button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => { setEditingVendorId(v.id); setEditName(v.name); setEditEmail(v.email); setEditPassword(v.password || ""); }} style={{ padding: "5px 10px", background: "#f0a92e", color: "white", border: "none", marginRight: "5px", borderRadius: "3px", cursor: "pointer" }}>📝 ედიტირება</button>
                            {!v.isApproved && (
                              <button onClick={() => submit({ intent: "approve_vendor", vendorId: v.id }, { method: "post" })} style={{ padding: "5px 10px", background: "#008060", color: "white", border: "none", marginRight: "5px", borderRadius: "3px", cursor: "pointer" }}>დამტკიცება</button>
                            )}
                            <button onClick={() => submit({ intent: "delete_vendor", vendorId: v.id }, { method: "post" })} style={{ padding: "5px 10px", background: "#bf2626", color: "white", border: "none", borderRadius: "3px", cursor: "pointer" }}>წაშლა</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {adminTab === "payouts" && (
            <div>
              <h3>💸 შემოსული Payout მოთხოვნები</h3>
              {payoutRequests.map(r => {
                const taxCalc = calculateNetPayout(r.amount, r.taxType);
                return (
                  <div key={r.id} style={{ border: "1px solid #ddd", padding: "15px", borderRadius: "6px", marginBottom: "10px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <strong>{r.vendorName}</strong>
                      <div style={{ fontSize: "13px", color: "#666", marginTop: "3px" }}>
                        მოთხოვნილი (Gross): ₾{r.amount.toFixed(2)} | გადასახადი: ₾{taxCalc.tax.toFixed(2)} ({taxCalc.details})
                      </div>
                      <div style={{ fontSize: "14px", fontWeight: "bold", color: "#2c6ecb", marginTop: "4px" }}>
                        🏦 ხელზე გადასარიცხი (Net): ₾{taxCalc.net.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      {r.status.includes("⏳") ? (
                        <button 
                          onClick={() => {
                            setPayoutRequests(prev => prev.map(p => p.id === r.id ? { ...p, status: "✅ გადარიცხულია" } : p));
                            alert("მოთხოვნა დადასტურდა!");
                          }}
                          style={{ padding: "8px 12px", background: "#008060", color: "white", border: "none", borderRadius: "4px", cursor: "pointer" }}
                        >
                          გადარიცხვის დადასტურება
                        </button>
                      ) : (
                        <span style={{ color: "#137333", fontWeight: "bold" }}>{r.status}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VENDOR DASHBOARD */}
      {screen === "vendor_dashboard" && currentUser && (
        <div style={{ maxWidth: "1100px", margin: "0 auto" }}>
          
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "white", padding: "20px", borderRadius: "10px", marginBottom: "20px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "15px" }}>
              <img src={vendorLogo} alt="Logo" style={{ width: "60px", height: "60px", borderRadius: "50%", objectFit: "cover", border: "2px solid #008060" }} />
              <div>
                <h2 style={{ margin: 0 }}>{currentUser.name} 🚀</h2>
                <p style={{ margin: "3px 0 0 0", fontSize: "13px", color: "#666" }}>
                  {vendorDesc} | ⚖️ საგადასახადო სტატუსი: <strong>
                    {currentVendorTaxStatus === "mcire" ? "მცირე მეწარმე (1%)" : currentVendorTaxStatus === "shps" ? "შპს (18% დღგ)" : "ფიზიკური პირი (24%)"}
                  </strong>
                </p>
              </div>
            </div>
            <button onClick={() => { setCurrentUser(null); setScreen("login"); }} style={{ padding: "8px 15px", background: "#5c5f62", color: "white", border: "none", borderRadius: "5px" }}>გამოსვლა</button>
          </div>

          {/* 🌟 ნავიგაციის თაბები ახალი თანმიმდევრობით */}
          <div style={{ display: "flex", gap: "10px", marginBottom: "20px", flexWrap: "wrap" }}>
            {["dashboard", "add_product", "products", "orders", "profile", "finance"].map(tab => (
              <button key={tab} onClick={() => setActiveTab(tab)} style={{ padding: "10px 20px", background: activeTab === tab ? "#008060" : "white", color: activeTab === tab ? "white" : "#333", border: "none", borderRadius: "5px", fontWeight: "bold", cursor: "pointer" }}>
                {tab === "dashboard" ? "მთავარი" : 
                 tab === "add_product" ? "დაამატე პროდუქტი" : 
                 tab === "products" ? "პროდუქტები" : 
                 tab === "orders" ? "შეკვეთები" : 
                 tab === "profile" ? "პროფილი" : "ფინანსები"}
              </button>
            ))}
          </div>

          {/* 1. თაბი: მთავარი */}
          {activeTab === "dashboard" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "20px" }}>
              <div style={{ background: "white", padding: "25px", borderRadius: "10px", textAlign: "center" }}>
                <span style={{ color: "#666" }}>სულ ბრუნვა საიტზე</span>
                <h2 style={{ color: "#333", fontSize: "28px", margin: "10px 0 0 0" }}>₾{totalSalesSum.toFixed(2)}</h2>
              </div>
              <div style={{ background: "white", padding: "25px", borderRadius: "10px", textAlign: "center" }}>
                <span style={{ color: "#754b02" }}>გამომუშავებული (Gross)</span>
                <h2 style={{ color: "#754b02", fontSize: "28px", margin: "10px 0 0 0" }}>₾{totalVendorGross.toFixed(2)}</h2>
              </div>
              <div style={{ background: "white", padding: "25px", borderRadius: "10px", textAlign: "center", border: "2px solid #008060" }}>
                <span style={{ color: "#008060", fontWeight: "bold" }}>💵 სუფთა ხელზე ასაღები (Net)</span>
                <h2 style={{ color: "#008060", fontSize: "28px", margin: "10px 0 0 0" }}>₾{financialCalculations.net.toFixed(2)}</h2>
              </div>
            </div>
          )}

          {/* 2. თაბი: დაამატე პროდუქტი */}
          {activeTab === "add_product" && (
            <div style={{ background: "white", padding: "30px", borderRadius: "10px", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
              <h3 style={{ borderBottom: "2px solid #eee", paddingBottom: "10px", marginBottom: "20px" }}>➕ ახალი პროდუქტის დამატება და Shopify სინქრონიზაცია</h3>
              
              <form onSubmit={handleFullProductSubmit} style={{ display: "grid", gap: "20px" }}>
                
                {/* ძირითადი დეტალები */}
                <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: "15px" }}>
                  <div>
                    <label style={{ display: "block", fontWeight: "bold", marginBottom: "5px", fontSize: "14px" }}>პროდუქტის დასახელება *</label>
                    <input type="text" value={prodTitle} onChange={e => setProdTitle(e.target.value)} placeholder="მაგ: პრემიუმ ჰუდი 'Neon Wave'" style={{ width: "100%", padding: "10px", borderRadius: "5px", border: "1px solid #ccc" }} required />
                  </div>
                  <div>
                    <label style={{ display: "block", fontWeight: "bold", marginBottom: "5px", fontSize: "14px" }}>SKU კოდი</label>
                    <input type="text" value={prodSku} onChange={e => setProdSku(e.target.value)} placeholder="MH-TSH-01" style={{ width: "100%", padding: "10px", borderRadius: "5px", border: "1px solid #ccc" }} />
                  </div>
                  <div>
                    <label style={{ display: "block", fontWeight: "bold", marginBottom: "5px", fontSize: "14px" }}>საწყისი რაოდენობა</label>
                    <input type="number" value={prodQty} onChange={e => setProdQty(e.target.value)} style={{ width: "100%", padding: "10px", borderRadius: "5px", border: "1px solid #ccc" }} />
                  </div>
                </div>

                {/* აღწერა */}
                <div>
                  <label style={{ display: "block", fontWeight: "bold", marginBottom: "5px", fontSize: "14px" }}>პროდუქტის აღწერა (Description)</label>
                  <textarea value={prodDesc} onChange={e => setProdDesc(e.target.value)} placeholder="აღწერეთ მასალა, პრინტის ხარისხი ან მოვლის წესები..." style={{ width: "100%", height: "100px", padding: "10px", borderRadius: "5px", border: "1px solid #ccc" }} />
                </div>

                {/* ფასები და მარჟები */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "15px", background: "#f8f9fa", padding: "15px", borderRadius: "6px" }}>
                  <div>
                    <label style={{ display: "block", fontWeight: "bold", marginBottom: "5px", fontSize: "14px", color: "#555" }}>ბაზისური ფასი (₾)</label>
                    <input type="number" value={prodPrice} onChange={e => setProdPrice(e.target.value)} placeholder="0.00" style={{ width: "100%", padding: "10px", borderRadius: "5px", border: "1px solid #ccc" }} required />
                  </div>
                  <div>
                    <label style={{ display: "block", fontWeight: "bold", marginBottom: "5px", fontSize: "14px", color: "#008060" }}>შენი დასამატებელი მარჟა (₾)</label>
                    <input type="number" value={prodMargin} onChange={e => setProdMargin(e.target.value)} style={{ width: "100%", padding: "10px", borderRadius: "5px", border: "1px solid #008060", fontWeight: "bold", color: "#008060" }} />
                  </div>
                </div>

                {/* URL HANDLE სექცია */}
                <div>
                  <label style={{ display: "block", fontWeight: "bold", marginBottom: "5px", fontSize: "14px" }}>🔗 URL handle</label>
                  <div style={{ display: "flex", alignItems: "center", background: "#fafafa", border: "1px solid #ccc", borderRadius: "5px", overflow: "hidden" }}>
                    <span style={{ padding: "10px", color: "#666", fontSize: "14px", background: "#f1f2f4", borderRight: "1px solid #ccc" }}>
                      https://tshirt.ge/products/
                    </span>
                    <input 
                      type="text" 
                      value={prodUrlHandle} 
                      onChange={e => setProdUrlHandle(e.target.value)} 
                      placeholder="premium-hoodie-neon-wave" 
                      style={{ width: "100%", padding: "10px", border: "none", background: "transparent", outline: "none", fontSize: "14px" }} 
                    />
                  </div>
                </div>

                {/* მედია ფაილების ატვირთვა */}
                <div>
                  <label style={{ display: "block", fontWeight: "bold", marginBottom: "5px", fontSize: "14px" }}>📸 მედია (სურათები)</label>
                  <input type="file" multiple accept="image/*" onChange={handleMultipleImages} style={{ width: "100%", padding: "10px", background: "#fafafa", border: "1px dashed #ccc", borderRadius: "5px", cursor: "pointer" }} />
                  
                  {/* სურათების პრევიუ */}
                  {productImages.length > 0 && (
                    <div style={{ display: "flex", gap: "10px", marginTop: "15px", flexWrap: "wrap" }}>
                      {productImages.map((imgSrc, idx) => (
                        <div key={idx} style={{ position: "relative" }}>
                          <img src={imgSrc} alt="Preview" style={{ width: "80px", height: "80px", objectFit: "cover", borderRadius: "5px", border: "1px solid #ddd" }} />
                          <button 
                            type="button" 
                            onClick={() => setProductImages(productImages.filter((_, i) => i !== idx))}
                            style={{ position: "absolute", top: "-5px", right: "-5px", background: "#d92d20", color: "white", border: "none", borderRadius: "50%", width: "20px", height: "20px", cursor: "pointer", fontSize: "12px", display: "flex", alignItems: "center", justifyContent: "center" }}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ვარიაციები */}
                <div style={{ border: "1px solid #eee", padding: "15px", borderRadius: "5px" }}>
                  <label style={{ display: "block", fontWeight: "bold", marginBottom: "10px", fontSize: "14px" }}>🎨 ვარიაციები (ზომა / ფერი)</label>
                  <div style={{ display: "flex", gap: "10px", marginBottom: "10px" }}>
                    <input type="text" value={varSize} onChange={e => setVarSize(e.target.value)} placeholder="ზომა (მაგ. L)" style={{ padding: "8px", borderRadius: "5px", border: "1px solid #ccc", flex: 1 }} />
                    <input type="text" value={varColor} onChange={e => setVarColor(e.target.value)} placeholder="ფერი (მაგ. თეთრი)" style={{ padding: "8px", borderRadius: "5px", border: "1px solid #ccc", flex: 1 }} />
                    <button type="button" onClick={addVariantRow} style={{ padding: "8px 15px", background: "#2c6ecb", color: "white", border: "none", borderRadius: "5px", cursor: "pointer" }}>
                      + დამატება
                    </button>
                  </div>
                  
                  {variants.length > 0 && (
                    <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                      {variants.map((v, i) => (
                        <li key={i} style={{ display: "flex", justifyContent: "space-between", background: "#f8f9fa", padding: "8px 12px", marginBottom: "5px", borderRadius: "5px", border: "1px solid #eee" }}>
                          <span>ზომა: <strong>{v.size}</strong> | ფერი: <strong>{v.color}</strong></span>
                          <button type="button" onClick={() => removeVariantRow(i)} style={{ background: "transparent", border: "none", color: "#d92d20", cursor: "pointer", fontWeight: "bold" }}>წაშლა</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Submit */}
                <button type="submit" style={{ width: "100%", padding: "15px", background: "#008060", color: "white", border: "none", borderRadius: "5px", cursor: "pointer", fontSize: "16px", fontWeight: "bold" }}>
                  🚀 პროდუქტის შენახვა და სინქრონიზაცია
                </button>
              </form>
            </div>
          )}

          {/* 3. თაბი: პროდუქტები */}
          {activeTab === "products" && (
            <div style={{ background: "white", padding: "30px", borderRadius: "10px", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
              <h3 style={{ borderBottom: "2px solid #eee", paddingBottom: "10px", marginBottom: "20px" }}>📦 ჩემი პროდუქტები</h3>
              {myProductsList.length === 0 ? (
                <p style={{ color: "#666", textAlign: "center" }}>თქვენ ჯერ არ გაქვთ დამატებული პროდუქტები.</p>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "#f8f9fa", textAlign: "left" }}>
                      <th style={{ padding: "12px", borderBottom: "2px solid #ddd" }}>დასახელება</th>
                      <th style={{ padding: "12px", borderBottom: "2px solid #ddd" }}>Shopify ID</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myProductsList.map((product, idx) => (
                      <tr key={idx} style={{ borderBottom: "1px solid #eee" }}>
                        <td style={{ padding: "12px" }}><strong>{product.title}</strong></td>
                        <td style={{ padding: "12px", color: "#666", fontSize: "13px" }}>{product.shopifyId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 4. თაბი: შეკვეთები */}
          {activeTab === "orders" && (
            <div style={{ background: "white", padding: "30px", borderRadius: "10px", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
              <h3 style={{ borderBottom: "2px solid #eee", paddingBottom: "10px", marginBottom: "20px" }}>🛒 შემოსული შეკვეთები</h3>
              
              <div style={{ display: "flex", gap: "15px", marginBottom: "20px" }}>
                <input type="date" value={orderStartDate} onChange={e => setOrderStartDate(e.target.value)} style={{ padding: "8px", borderRadius: "5px", border: "1px solid #ccc" }} />
                <input type="date" value={orderEndDate} onChange={e => setOrderEndDate(e.target.value)} style={{ padding: "8px", borderRadius: "5px", border: "1px solid #ccc" }} />
                <button onClick={() => { setOrderStartDate(""); setOrderEndDate(""); }} style={{ padding: "8px 15px", background: "#f1f2f4", border: "none", borderRadius: "5px", cursor: "pointer" }}>გასუფთავება</button>
              </div>

              {filteredOrders.length === 0 ? (
                <p style={{ color: "#666" }}>ამ პერიოდში შეკვეთები არ მოიძებნა.</p>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "#f8f9fa", textAlign: "left" }}>
                      <th style={{ padding: "12px", borderBottom: "2px solid #ddd" }}>ID</th>
                      <th style={{ padding: "12px", borderBottom: "2px solid #ddd" }}>თარიღი</th>
                      <th style={{ padding: "12px", borderBottom: "2px solid #ddd" }}>პროდუქტი</th>
                      <th style={{ padding: "12px", borderBottom: "2px solid #ddd" }}>თქვენი მარჟა</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.map(order => (
                      <tr key={order.id} style={{ borderBottom: "1px solid #eee" }}>
                        <td style={{ padding: "12px", color: "#2c6ecb", fontWeight: "bold" }}>{order.id}</td>
                        <td style={{ padding: "12px", color: "#666" }}>{order.date}</td>
                        <td style={{ padding: "12px" }}>{order.title}</td>
                        <td style={{ padding: "12px", color: "#008060", fontWeight: "bold" }}>₾{order.margin.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 5. თაბი: პროფილი */}
          {activeTab === "profile" && (
            <div style={{ background: "white", padding: "30px", borderRadius: "10px", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
              <h3 style={{ borderBottom: "2px solid #eee", paddingBottom: "10px", marginBottom: "20px" }}>👤 პროფილის რედაქტირება</h3>
              <div style={{ display: "grid", gap: "20px", maxWidth: "600px" }}>
                <div>
                  <label style={{ display: "block", fontWeight: "bold", marginBottom: "10px" }}>ბრენდის ლოგო</label>
                  <div style={{ display: "flex", alignItems: "center", gap: "15px" }}>
                    <img src={vendorLogo} alt="Logo Preview" style={{ width: "80px", height: "80px", borderRadius: "50%", objectFit: "cover", border: "1px solid #ccc" }} />
                    <input type="file" accept="image/*" onChange={handleLocalPhotoUpload} style={{ border: "1px solid #ccc", padding: "5px", borderRadius: "5px" }} />
                  </div>
                </div>
                <div>
                  <label style={{ display: "block", fontWeight: "bold", marginBottom: "5px" }}>ბრენდის აღწერა</label>
                  <textarea value={vendorDesc} onChange={e => setVendorDesc(e.target.value)} style={{ width: "100%", height: "100px", padding: "10px", borderRadius: "5px", border: "1px solid #ccc" }} />
                </div>
                <button onClick={saveProfile} style={{ padding: "12px", background: "#008060", color: "white", border: "none", borderRadius: "5px", cursor: "pointer", fontWeight: "bold" }}>
                  💾 მონაცემების შენახვა
                </button>
              </div>
            </div>
          )}

          {/* 6. თაბი: ფინანსები */}
          {activeTab === "finance" && (
            <div style={{ background: "white", padding: "30px", borderRadius: "10px", boxShadow: "0 4px 12px rgba(0,0,0,0.05)" }}>
              <h3 style={{ borderBottom: "2px solid #eee", paddingBottom: "10px", marginBottom: "20px" }}>💳 ფინანსები და Payout</h3>
              
              <div style={{ background: "#f8f9fa", padding: "20px", borderRadius: "8px", marginBottom: "20px" }}>
                <p style={{ margin: "0 0 10px 0", color: "#666" }}>ხელმისაწვდომი ბალანსი გამოსატანად (Net):</p>
                <h2 style={{ margin: 0, color: "#008060", fontSize: "32px" }}>₾{financialCalculations.net.toFixed(2)}</h2>
                <p style={{ fontSize: "13px", color: "#888", marginTop: "10px" }}>* გათვალისწინებულია თქვენი საგადასახადო სტატუსის დაქვითვები.</p>
              </div>

              <div style={{ maxWidth: "400px" }}>
                <label style={{ display: "block", fontWeight: "bold", marginBottom: "5px" }}>ანგარიშის ნომერი (IBAN)</label>
                <input type="text" value={ibanInput} onChange={e => setIbanInput(e.target.value)} placeholder="GE00TB0000000000000000" style={{ width: "100%", padding: "12px", borderRadius: "5px", border: "1px solid #ccc", marginBottom: "15px" }} />
                
                <button 
                  onClick={() => alert(`Payout მოთხოვნა ₾${financialCalculations.net.toFixed(2)} ოდენობით გაგზავნილია ადმინისტრატორთან!`)}
                  disabled={financialCalculations.net <= 0}
                  style={{ width: "100%", padding: "12px", background: financialCalculations.net > 0 ? "#2c6ecb" : "#ccc", color: "white", border: "none", borderRadius: "5px", cursor: financialCalculations.net > 0 ? "pointer" : "not-allowed", fontWeight: "bold" }}
                >
                  გამოტანის მოთხოვნა
                </button>
              </div>
            </div>
          )}

        </div>
      )}
    </div>
  );
}