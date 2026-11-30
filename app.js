import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);

let editingListingId = null;

$("year").textContent = new Date().getFullYear();

function escapeHtml(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

// تحميل الأقسام
async function loadCategories() {
  const { data, error } = await supabase
    .from("categories")
    .select("id,name")
    .order("id");

  if (error) {
    $("categories").innerHTML = '<span class="muted">تعذّر تحميل الأقسام.</span>';
    return;
  }

  $("categories").innerHTML = (data || [])
    .map(c => `<span class="chip">${escapeHtml(c.name)}</span>`)
    .join("") || '<span class="muted">لا توجد أقسام بعد.</span>';
}

// تحميل الإعلانات
async function loadListings() {
  const { data: { user } } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from("listings")
    .select("*")
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) {
    $("listings").innerHTML = '<p class="muted">تعذّر تحميل الإعلانات حالياً.</p>';
    return;
  }

  $("listings").innerHTML = (data || []).map(x => `
    <article class="listing">
      ${x.image_url ? `<img class="listing-image" src="${escapeHtml(x.image_url)}" alt="صورة الإعلان" loading="lazy">` : ""}
      <h3>${escapeHtml(x.title || "إعلان")}</h3>
      <p>${escapeHtml(x.description || "")}</p>
      <div class="price">${x.price == null ? "" : Number(x.price).toLocaleString("ar")}</div>
      <p>${escapeHtml(x.country || "")}</p>
      ${user && x.user_id === user.id ? `
        <button data-edit="${escapeHtml(x.id)}">تعديل</button>
        <button data-delete="${escapeHtml(x.id)}">حذف</button>
      ` : ""}
    </article>
  `).join("") || '<p class="muted">ما في إعلانات حالياً.</p>';

  // زر تعديل الإعلان
  document.querySelectorAll("[data-edit]").forEach(btn => {
    btn.onclick = async () => {
      const { data: item, error } = await supabase
        .from("listings")
        .select("*")
        .eq("id", btn.dataset.edit)
        .eq("user_id", user.id)
        .single();

      if (error || !item) {
        alert("تعذّر فتح الإعلان للتعديل.");
        return;
      }

      editingListingId = item.id;
      $("title").value = item.title || "";
      $("description").value = item.description || "";
      $("price").value = item.price ?? "";
      $("country").value = item.country || "";
      $("listingImage").value = "";

      $("imagePreview").hidden = !item.image_url;
      if (item.image_url) $("imagePreview").src = item.image_url;

      $("saveListing").textContent = "حفظ التعديل";
      $("listingMessage").textContent = "";
      $("listingDialog").showModal();
    };
  });

  // زر حذف الإعلان
  document.querySelectorAll("[data-delete]").forEach(btn => {
    btn.onclick = async () => {
      if (!confirm("متأكدة بدك تحذفي الإعلان؟")) return;

      const { error } = await supabase
        .from("listings")
        .delete()
        .eq("id", btn.dataset.delete)
        .eq("user_id", user.id);

      if (error) {
        alert("ما قدرنا نحذف الإعلان: " + error.message);
      } else {
        alert("تم حذف الإعلان.");
        loadListings();
      }
    };
  });
}

// فتح الحساب
$("accountBtn").onclick = () => $("accountDialog").showModal();

// إضافة إعلان جديد
$("postBtn").onclick = async () => {
  const { data } = await supabase.auth.getSession();

  if (!data.session) {
    $("accountDialog").showModal();
    $("accountMessage").textContent = "سجّلي الدخول أولاً حتى تقدري تضيفي إعلان.";
    return;
  }

  editingListingId = null;
  $("title").value = "";
  $("description").value = "";
  $("price").value = "";
  $("country").value = "";
  $("listingImage").value = "";
  $("imagePreview").hidden = true;
  $("imagePreview").removeAttribute("src");
  $("saveListing").textContent = "نشر الإعلان";
  $("listingMessage").textContent = "";

  $("listingDialog").showModal();
};

// إنشاء حساب
$("signUp").onclick = async (e) => {
  e.preventDefault();

  const { error } = await supabase.auth.signUp({
    email: $("email").value.trim(),
    password: $("password").value
  });

  $("accountMessage").textContent = error
    ? error.message
    : "تم إرسال طلب إنشاء الحساب. راجعي بريدك.";
};

// تسجيل الدخول
$("signIn").onclick = async (e) => {
  e.preventDefault();

  const { error } = await supabase.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });

  $("accountMessage").textContent = error
    ? error.message
    : "تم تسجيل الدخول.";

  if (!error) {
    $("accountDialog").close();
    await loadListings();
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
    redirectTo: "https://wild-frost-24a0.www-chouchou44-com.workers.dev/"
  });

  $("accountMessage").textContent = error
    ? error.message
    : "تم إرسال رابط استعادة كلمة المرور إلى بريدك.";
};

// تغيير كلمة المرور
// تغيير كلمة المرور
supabase.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") {
    $("newPassword").value = "";
    $("passwordMessage").textContent = "اكتبي كلمة المرور الجديدة.";
    $("passwordDialog").showModal();
  }
});

$("updatePassword").onclick = async () => {
  const password = $("newPassword").value;

  if (password.length < 8) {
    $("passwordMessage").textContent =
      "كلمة المرور لازم تكون 8 أحرف على الأقل.";
    return;
  }

  const button = $("updatePassword");
  button.disabled = true;

  const { error } = await supabase.auth.updateUser({
    password: password
  });

  $("passwordMessage").textContent = error
    ? error.message
    : "تم تغيير كلمة المرور بنجاح ❤️";

  button.disabled = false;

  if (!error) {
    setTimeout(() => $("passwordDialog").close(), 2000);
  }
};
      

      

// معاينة الصورة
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
  $("listingMessage").textContent = "تم اختيار الصورة.";
});

// نشر إعلان أو حفظ التعديل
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
  $("listingMessage").textContent = file
    ? "عم نرفع الصورة..."
    : "عم نحفظ الإعلان...";

  try {
    if (file) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${user.id}/${Date.now()}-${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from("cherry-market-images")
        .upload(path, file, {
          upsert: false,
          contentType: file.type
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = supabase.storage
        .from("cherry-market-images")
        .getPublicUrl(path);

      payload.image_url = publicData.publicUrl;
    }

    let result;

    if (editingListingId) {
      result = await supabase
        .from("listings")
        .update(payload)
        .eq("id", editingListingId)
        .eq("user_id", user.id);
    } else {
      result = await supabase
        .from("listings")
        .insert(payload);
    }

    if (result.error) throw result.error;

    $("listingMessage").textContent = editingListingId
      ? "تم تعديل الإعلان بنجاح!"
      : "تم نشر الإعلان بنجاح!";

    editingListingId = null;

    $("title").value = "";
    $("description").value = "";
    $("price").value = "";
    $("country").value = "";
    $("listingImage").value = "";
    $("imagePreview").hidden = true;
    $("imagePreview").removeAttribute("src");
    $("saveListing").textContent = "نشر الإعلان";

    $("listingDialog").close();
    await loadListings();

  } catch (error) {
    $("listingMessage").textContent =
      `ما قدرنا نحفظ الإعلان: ${error.message || "خطأ غير معروف"}`;
  } finally {
    button.disabled = false;
  }
};

// حالة الاتصال
supabase.auth.getSession().then(({ data }) => {
  $("connection").textContent = data.session
    ? "متصل بالحساب"
    : "قاعدة البيانات جاهزة";
});

// تشغيل التطبيق
loadCategories();
loadListings();
