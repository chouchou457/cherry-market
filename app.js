import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);

$("year").textContent = new Date().getFullYear();
let editingListingId = null;
async function loadCategories() {
  const { data, error } = await supabase.from("categories").select("id,name").order("id");
  if (error) {
    $("categories").innerHTML = '<span class="muted">تعذّر تحميل الأقسام.</span>';
    return;
  }
  $("categories").innerHTML = (data || []).map(c => `<span class="chip">${escapeHtml(c.name)}</span>`).join("") || '<span class="muted">لا توجد أقسام بعد.</span>';
}

async function loadListings() {
  const { data, error } = await supabase.from("listings").select("*").eq("status","active").order("created_at",{ascending:false}).limit(30);
  if (error) {
    $("listings").innerHTML = '<p class="muted">تعذّر تحميل الإعلانات حالياً.</p>';
    return;
  }
  $("listings").innerHTML = (data || []).map(x => `<article class="listing">${x.image_url ? `<img class="listing-image" src="${escapeHtml(x.image_url)}" alt="${escapeHtml(x.title || "صورة الإعلان")}" loading="lazy">` : ""}<h3>${escapeHtml(x.title || "إعلان")}</h3><p>${escapeHtml(x.description || "")}</p><div class="price">${x.price == null ? "" : Number(x.price).toLocaleString("ar")}</div><p>${escapeHtml(x.country || "")}</p></article>`).join("") || '<p class="muted">ما في إعلانات حالياً.</p>';
}

function escapeHtml(v) {
  return String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

$("accountBtn").onclick = () => $("accountDialog").showModal();

$("postBtn").onclick = async () => {
  const { data } = await supabase.auth.getSession();
  if (!data.session) {
    $("accountDialog").showModal();
    $("accountMessage").textContent = "سجّلي الدخول أولاً حتى تقدري تضيفي إعلان.";
  } else {
    $("listingDialog").showModal();
  }
};

$("signUp").onclick = async (e) => {
  e.preventDefault();
  const { error } = await supabase.auth.signUp({
    email: $("email").value.trim(),
    password: $("password").value
  });
  $("accountMessage").textContent = error ? error.message : "تم إرسال طلب إنشاء الحساب. راجعي بريدك.";
};

$("signIn").onclick = async (e) => {
  e.preventDefault();
  const { error } = await supabase.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });
  $("accountMessage").textContent = error ? error.message : "تم تسجيل الدخول.";
  if (!error) {
    $("accountDialog").close();
    $("listingDialog").showModal();
  }
};

// استعادة كلمة المرور
$("forgotPassword").onclick = async () => {
  const email = $("email").value.trim();

  if (!email) {
    $("accountMessage").textContent = "اكتبي بريدك الإلكتروني أولاً.";
    return;
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: "https://polished-lake-b120.www-chouchou44-com.workers.dev/"
  });

  $("accountMessage").textContent = error
    ? error.message
    : "تم إرسال رابط استعادة كلمة المرور إلى بريدك.";
};

// تغيير كلمة المرور بعد فتح رابط الاستعادة
supabase.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") {
    setTimeout(async () => {
      const newPassword = prompt("اكتبي كلمة المرور الجديدة (8 أحرف على الأقل):");
      if (!newPassword || newPassword.length < 8) {
        alert("كلمة المرور يجب أن تكون 8 أحرف على الأقل.");
        return;
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      alert(error ? error.message : "تم تغيير كلمة المرور بنجاح.");
    }, 500);
  }
});

$("listingImage").addEventListener("change", () => {
  const file = $("listingImage").files?.[0];
  const preview = $("imagePreview");

  if (!file) {
    preview.hidden = true;
    preview.removeAttribute("src");
    return;
  }

  if (!file.type.startsWith("image/")) {
    $("listingMessage").textContent = "اختاري ملف صورة فقط.";
    $("listingImage").value = "";
    preview.hidden = true;
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    $("listingMessage").textContent = "اختاري صورة أقل من 5 ميغابايت.";
    $("listingImage").value = "";
    preview.hidden = true;
    return;
  }

  preview.src = URL.createObjectURL(file);
  preview.hidden = false;
  $("listingMessage").textContent = "تم اختيار الصورة، اضغطي نشر الإعلان.";
});

$("saveListing").onclick = async () => {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    $("listingMessage").textContent = "سجّلي الدخول أولاً.";
    return;
  }

  const payload = {
    title: $("title").value.trim(),
    description: $("description").value.trim(),
    price: $("price").value ? Number($("price").value) : null,
    country: $("country").value.trim(),
    user_id: user.id,
    status: "active"
  };

  if (!payload.title) {
    $("listingMessage").textContent = "اكتبي عنوان الإعلان.";
    return;
  }

  const file = $("listingImage").files?.[0];
  const button = $("saveListing");
  button.disabled = true;
  $("listingMessage").textContent = file ? "عم نرفع الصورة وننشر الإعلان..." : "عم ننشر الإعلان...";

  try {
    if (file) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${user.id}/${Date.now()}-${safeName}`;
      const { error: uploadError } = await supabase.storage.from("cherry-market-images").upload(path, file, {
        upsert: false,
        contentType: file.type
      });
      if (uploadError) throw uploadError;

      const { data: publicData } = supabase.storage.from("cherry-market-images").getPublicUrl(path);
      payload.image_url = publicData.publicUrl;
    }

    const { error } = await supabase.from("listings").insert(payload);
    if (error) throw error;

    $("listingMessage").textContent = "تم نشر الإعلان بنجاح!";
    $("title").value = "";
    $("description").value = "";
    $("price").value = "";
    $("country").value = "";
    $("listingImage").value = "";
    $("imagePreview").hidden = true;
    $("imagePreview").removeAttribute("src");
    $("listingDialog").close();
    loadListings();

  } catch (error) {
    $("listingMessage").textContent = `ما قدرنا ننشر الإعلان: ${error.message || "خطأ غير معروف"}`;
  } finally {
    button.disabled = false;
  }
};

supabase.auth.getSession().then(({data}) => {
  $("connection").textContent = data.session ? "متصل بالحساب" : "قاعدة البيانات جاهزة";
});

loadCategories();
loadListings();
