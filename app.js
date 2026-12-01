
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = id => document.getElementById(id);

let currentUser = null;
let currentListing = null;
let editingListingId = null;
let allListings = [];
let favoriteIds = [];
let showingFavorites = false;

$("year").textContent = new Date().getFullYear();

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  }[c]));
}

function say(id, text) {
  if ($(id)) $(id).textContent = text;
}

function show(id) {
  if ($(`${id}`) && !$(`${id}`).open) $(`${id}`).showModal();
}

function close(id) {
  if ($(`${id}`)?.open) $(`${id}`).close();
}

// ======================
// الحساب وتسجيل الدخول
// ======================

async function updateAccountButtons() {
  const { data } = await supabase.auth.getSession();
  currentUser = data.session?.user || null;

  $("accountBtn").hidden = !!currentUser;
  $("signOutBtn").hidden = !currentUser;
  $("profileBtn").hidden = !currentUser;

  await loadFavorites();
  renderListings();
}

$("accountBtn").onclick = () => show("accountDialog");

$("signOutBtn").onclick = async () => {
  if (!confirm("متأكدة بدك تسجّلي الخروج؟")) return;

  const { error } = await supabase.auth.signOut();

  if (error) {
    alert(error.message);
    return;
  }

  currentUser = null;
  favoriteIds = [];
  showingFavorites = false;
  await updateAccountButtons();
  await loadListings();
  alert("تم تسجيل الخروج ❤️");
};

$("signUp").onclick = async event => {
  event.preventDefault();

  const email = $("email").value.trim();
  const password = $("password").value;

  if (!email || password.length < 8) {
    say("accountMessage", "اكتبي البريد وكلمة مرور من 8 أحرف على الأقل.");
    return;
  }

  const { error } = await supabase.auth.signUp({ email, password });

  say("accountMessage", error
    ? error.message
    : "تم إرسال طلب إنشاء الحساب. راجعي بريدك الإلكتروني.");
};

$("signIn").onclick = async event => {
  event.preventDefault();

  const { error } = await supabase.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });

  if (error) {
    say("accountMessage", error.message);
    return;
  }

  close("accountDialog");
  await updateAccountButtons();
  await loadListings();
  say("connection", "متصل بالحساب");
};

$("forgotPassword").onclick = async () => {
  const email = $("email").value.trim();

  if (!email) {
    say("accountMessage", "اكتبي بريدك الإلكتروني أولاً.");
    return;
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: "https://wild-frost-24a0.www-chouchou44-com.workers.dev/"
  });

  say("accountMessage", error
    ? error.message
    : "تم إرسال رابط استعادة كلمة المرور إلى بريدك.");
};

supabase.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") {
    $("newPassword").value = "";
    say("passwordMessage", "اكتبي كلمة المرور الجديدة.");
    show("passwordDialog");
  }
});

$("updatePassword").onclick = async () => {
  const password = $("newPassword").value;

  if (password.length < 8) {
    say("passwordMessage", "كلمة المرور لازم تكون 8 أحرف على الأقل.");
    return;
  }

  $("updatePassword").disabled = true;

  const { error } = await supabase.auth.updateUser({ password });

  say("passwordMessage", error
    ? error.message
    : "تم تغيير كلمة المرور بنجاح ❤️");

  $("updatePassword").disabled = false;

  if (!error) setTimeout(() => close("passwordDialog"), 1500);
};

// ======================
// الأقسام
// ======================

async function loadCategories() {
  const { data, error } = await supabase
    .from("categories")
    .select("id,name")
    .order("id");

  if (error) {
    $("categories").innerHTML = '<span class="muted">تعذّر تحميل الأقسام.</span>';
    return;
  }

  const categories = data || [];

  $("categories").innerHTML = categories.map(c => `
    <button type="button" class="chip" data-category="${esc(c.id)}">
      ${esc(c.name)}
    </button>
  `).join("") || '<span class="muted">لا توجد أقسام.</span>';

  $("category").innerHTML =
    '<option value="">اختاري القسم</option>' +
    categories.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");

  $("filterCategory").innerHTML =
    '<option value="">كل الأقسام</option>' +
    categories.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
}

// ======================
// المفضّلة
// ======================

async function loadFavorites() {
  favoriteIds = [];
  if (!currentUser) return;

  const { data, error } = await supabase
    .from("favorites")
    .select("listing_id")
    .eq("user_id", currentUser.id);

  if (!error) {
    favoriteIds = (data || []).map(x => String(x.listing_id));
  }
}

async function toggleFavorite(item) {
  if (!currentUser) {
    say("accountMessage", "سجّلي الدخول أولاً لاستخدام المفضّلة.");
    show("accountDialog");
    return;
  }

  const id = String(item.id);
  const exists = favoriteIds.includes(id);

  const result = exists
    ? await supabase.from("favorites")
        .delete()
        .eq("listing_id", item.id)
        .eq("user_id", currentUser.id)
    : await supabase.from("favorites")
        .insert({ listing_id: item.id, user_id: currentUser.id });

  if (result.error) {
    alert("تعذّر تحديث المفضّلة: " + result.error.message);
    return;
  }

  await loadFavorites();
  renderListings();

  $("favoriteListing").textContent = favoriteIds.includes(id)
    ? "❤️ إزالة من المفضّلة"
    : "❤️ أضف للمفضّلة";
}

$("favoritesBtn").onclick = () => {
  showingFavorites = !showingFavorites;
  renderListings();
};

// ======================
// البحث وعرض الإعلانات
// ======================

function renderListings() {
  let items = [...allListings];

  const search = $("searchInput").value.trim().toLowerCase();
  const category = $("filterCategory").value;
  const country = $("filterCountry").value.trim().toLowerCase();
  const min = $("minPrice").value;
  const max = $("maxPrice").value;

  if (showingFavorites) {
    items = items.filter(x => favoriteIds.includes(String(x.id)));
  }

  if (search) {
    items = items.filter(x =>
      `${x.title || ""} ${x.description || ""}`.toLowerCase().includes(search)
    );
  }

  if (category) {
    items = items.filter(x => String(x.category_id) === category);
  }

  if (country) {
    items = items.filter(x =>
      String(x.country || "").toLowerCase().includes(country)
    );
  }

  if (min !== "") {
    items = items.filter(x => x.price != null && Number(x.price) >= Number(min));
  }

  if (max !== "") {
    items = items.filter(x => x.price != null && Number(x.price) <= Number(max));
  }

  $("favoritesBtn").textContent = showingFavorites
    ? "عرض كل الإعلانات"
    : "❤️ المفضّلة";

  $("listings").innerHTML = items.map(item => `
    <article class="listing" data-details="${esc(item.id)}">
      ${item.image_url
        ? `<img class="listing-image" src="${esc(item.image_url)}" alt="صورة الإعلان" loading="lazy">`
        : ""}
      <h3>${esc(item.title || "إعلان")}</h3>
      <p>${esc(item.description || "")}</p>
      <div class="price">
        ${item.price == null ? "السعر غير محدد" : Number(item.price).toLocaleString("ar")}
      </div>
      <p>${esc(item.country || "")}</p>
      ${favoriteIds.includes(String(item.id)) ? "<span>❤️</span>" : ""}
      ${currentUser && item.user_id === currentUser.id ? `
        <button type="button" data-edit="${esc(item.id)}">تعديل</button>
        <button type="button" data-delete="${esc(item.id)}">حذف</button>
      ` : ""}
    </article>
  `).join("") || '<p class="muted">ما في إعلانات مطابقة حالياً.</p>';
}

async function loadListings() {
  const { data, error } = await supabase
    .from("listings")
    .select("*")
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    $("listings").innerHTML = '<p class="muted">تعذّر تحميل الإعلانات.</p>';
    return;
  }

  allListings = data || [];
  renderListings();
}

["searchInput", "filterCategory", "filterCountry", "minPrice", "maxPrice"]
  .forEach(id => {
    $(id).addEventListener("input", renderListings);
    $(id).addEventListener("change", renderListings);
  });

$("clearFilters").onclick = () => {
  $("searchInput").value = "";
  $("filterCategory").value = "";
  $("filterCountry").value = "";
  $("minPrice").value = "";
  $("maxPrice").value = "";
  showingFavorites = false;
  renderListings();
};

$("categories").onclick = event => {
  const button = event.target.closest("[data-category]");
  if (!button) return;

  $("filterCategory").value = button.dataset.category;
  renderListings();
};

// ======================
// تفاصيل الإعلان
// ======================

async function openDetails(item) {
  currentListing = item;

  $("detailsTitle").textContent = item.title || "إعلان";
  $("detailsDescription").textContent = item.description || "لا يوجد وصف.";
  $("detailsPrice").textContent = item.price == null
    ? "السعر غير محدد"
    : Number(item.price).toLocaleString("ar");
  $("detailsCountry").textContent = item.country || "";

  $("detailsImage").hidden = !item.image_url;
  if (item.image_url) $("detailsImage").src = item.image_url;
  else $("detailsImage").removeAttribute("src");

  $("favoriteListing").textContent = favoriteIds.includes(String(item.id))
    ? "❤️ إزالة من المفضّلة"
    : "❤️ أضف للمفضّلة";

  $("sellerInfo").textContent = "جارٍ تحميل معلومات البائع...";
  $("sellerReviews").textContent = "";
  $("sellerListings").textContent = "";

  show("detailsDialog");

  const { data: profile } = await supabase
    .from("seller_profiles")
    .select("display_name,whatsapp,country")
    .eq("id", item.user_id)
    .maybeSingle();

  if (currentListing?.id !== item.id) return;

  $("sellerInfo").innerHTML = `
    <p><strong>البائع:</strong> ${esc(profile?.display_name || "بائع")}</p>
    <p><strong>الدولة:</strong> ${esc(profile?.country || item.country || "غير محددة")}</p>
  `;

  $("contactSeller").disabled = !profile?.whatsapp;
  $("contactSeller").textContent = profile?.whatsapp
    ? "تواصل عبر واتساب"
    : "البائع لم يضف رقم واتساب";

  await loadSellerReviews(item.user_id);
  await loadSellerListings(item.user_id, item.id);
}

$("listings").onclick = async event => {
  const editButton = event.target.closest("[data-edit]");
  const deleteButton = event.target.closest("[data-delete]");

  if (editButton) {
    event.stopPropagation();
    await editListing(editButton.dataset.edit);
    return;
  }

  if (deleteButton) {
    event.stopPropagation();
    await deleteListing(deleteButton.dataset.delete);
    return;
  }

  const card = event.target.closest("[data-details]");
  if (!card) return;

  const item = allListings.find(x => String(x.id) === card.dataset.details);
  if (item) await openDetails(item);
};

$("favoriteListing").onclick = () => {
  if (currentListing) toggleFavorite(currentListing);
};

$("contactSeller").onclick = async () => {
  if (!currentListing) return;

  const { data: profile } = await supabase
    .from("seller_profiles")
    .select("whatsapp")
    .eq("id", currentListing.user_id)
    .maybeSingle();

  const phone = String(profile?.whatsapp || "").replace(/\D/g, "");

  if (!phone) {
    alert("البائع لم يضف رقم واتساب.");
    return;
  }

  window.open(`https://wa.me/${phone}`, "_blank", "noopener");
};

// ======================
// إعلانات البائع الأخرى
// ======================

async function loadSellerListings(sellerId, currentId) {
  const { data, error } = await supabase
    .from("listings")
    .select("id,title,price")
    .eq("user_id", sellerId)
    .eq("status", "active")
    .neq("id", currentId)
    .limit(10);

  if (error || !data?.length) {
    $("sellerListings").innerHTML = "<p>لا توجد إعلانات أخرى لهذا البائع.</p>";
    return;
  }

  $("sellerListings").innerHTML =
    "<h3>إعلانات أخرى للبائع</h3>" +
    data.map(x => `
      <p>${esc(x.title)} — ${x.price == null ? "السعر غير محدد" : Number(x.price).toLocaleString("ar")}</p>
    `).join("");
}

// ======================
// ملف البائع
// ======================

$("profileBtn").onclick = async () => {
  if (!currentUser) {
    show("accountDialog");
    return;
  }

  const { data, error } = await supabase
    .from("seller_profiles")
    .select("*")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) {
    say("profileMessage", error.message);
  } else {
    $("profileName").value = data?.display_name || "";
    $("profileWhatsapp").value = data?.whatsapp || "";
    $("profileCountry").value = data?.country || "";
    say("profileMessage", "");
  }

  show("profileDialog");
};

$("saveProfile").onclick = async () => {
  if (!currentUser) return;

  const payload = {
    id: currentUser.id,
    display_name: $("profileName").value.trim(),
    whatsapp: $("profileWhatsapp").value.trim(),
    country: $("profileCountry").value.trim()
  };

  $("saveProfile").disabled = true;
  say("profileMessage", "جارٍ حفظ الملف...");

  const { error } = await supabase
    .from("seller_profiles")
    .upsert(payload, { onConflict: "id" });

  $("saveProfile").disabled = false;

  say("profileMessage", error
    ? "تعذّر الحفظ: " + error.message
    : "تم حفظ ملفك بنجاح ❤️");
};

// ======================
// تقييمات البائع
// ======================

async function loadSellerReviews(sellerId) {
  const { data, error } = await supabase
    .from("seller_reviews")
    .select("rating,comment,created_at")
    .eq("seller_id", sellerId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    $("sellerReviews").innerHTML = "<p>تعذّر تحميل التقييمات.</p>";
    return;
  }

  if (!data?.length) {
    $("sellerReviews").innerHTML = "<h3>تقييمات البائع</h3><p>لا توجد تقييمات بعد.</p>";
    return;
  }

  const average = data.reduce((sum, x) => sum + Number(x.rating), 0) / data.length;

  $("sellerReviews").innerHTML = `
    <h3>تقييمات البائع</h3>
    <p>⭐ ${average.toFixed(1)} من 5 — ${data.length} تقييم</p>
    ${data.map(x => `
      <div class="review">
        <p>${"★".repeat(Number(x.rating))}${"☆".repeat(5 - Number(x.rating))}</p>
        <p>${esc(x.comment || "")}</p>
      </div>
    `).join("")}
  `;
}

$("openReview").onclick = () => {
  if (!currentUser) {
    show("accountDialog");
    return;
  }

  if (!currentListing) return;

  if (currentListing.user_id === currentUser.id) {
    alert("ما فيكي تقيّمي إعلانك.");
    return;
  }

  $("reviewComment").value = "";
  say("reviewMessage", "");
  show("reviewDialog");
};

$("sendReview").onclick = async () => {
  if (!currentUser || !currentListing) return;

  const rating = Number($("reviewRating").value);
  const comment = $("reviewComment").value.trim();

  $("sendReview").disabled = true;

  const { error } = await supabase
    .from("seller_reviews")
    .insert({
      reviewer_id: currentUser.id,
      seller_id: currentListing.user_id,
      rating,
      comment
    });

  $("sendReview").disabled = false;

  if (error) {
    say("reviewMessage", error.code === "23505"
      ? "سبق وقيّمتي هالبائع."
      : "تعذّر إرسال التقييم: " + error.message);
    return;
  }

  say("reviewMessage", "شكراً! تم إرسال تقييمك ❤️");
  await loadSellerReviews(currentListing.user_id);
};

// ======================
// الإبلاغ عن إعلان
// ======================

$("reportListing").onclick = () => {
  if (!currentUser) {
    show("accountDialog");
    return;
  }

  if (!currentListing) return;

  $("reportReason").value = "";
  $("reportDetails").value = "";
  say("reportMessage", "");
  show("reportDialog");
};

$("sendReport").onclick = async () => {
  if (!currentUser || !currentListing) return;

  const reason = $("reportReason").value;

  if (!reason) {
    say("reportMessage", "اختاري سبب البلاغ.");
    return;
  }

  $("sendReport").disabled = true;

  const { error } = await supabase
    .from("listing_reports")
    .insert({
      listing_id: currentListing.id,
      reporter_id: currentUser.id,
      reason,
      details: $("reportDetails").value.trim()
    });

  $("sendReport").disabled = false;

  say("reportMessage", error
    ? "تعذّر إرسال البلاغ: " + error.message
    : "تم إرسال البلاغ، شكراً لمساعدتنا ❤️");
};

// ======================
// إضافة وتعديل وحذف إعلان
// ======================

$("postBtn").onclick = async () => {
  if (!currentUser) {
    say("accountMessage", "سجّلي الدخول أولاً حتى تقدري تضيفي إعلان.");
    show("accountDialog");
    return;
  }

  editingListingId = null;
  $("title").value = "";
  $("description").value = "";
  $("price").value = "";
  $("country").value = "";
  $("category").value = "";
  $("listingImage").value = "";
  $("imagePreview").hidden = true;
  $("imagePreview").removeAttribute("src");
  $("saveListing").textContent = "نشر الإعلان";
  say("listingMessage", "");
  show("listingDialog");
};

async function editListing(id) {
  if (!currentUser) return;

  const { data: item, error } = await supabase
    .from("listings")
    .select("*")
    .eq("id", id)
    .eq("user_id", currentUser.id)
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
  $("category").value = item.category_id || "";
  $("listingImage").value = "";
  $("imagePreview").hidden = !item.image_url;

  if (item.image_url) $("imagePreview").src = item.image_url;

  $("saveListing").textContent = "حفظ التعديل";
  say("listingMessage", "");
  show("listingDialog");
}

async function deleteListing(id) {
  if (!currentUser || !confirm("متأكدة بدك تحذفي الإعلان؟")) return;

  const { error } = await supabase
    .from("listings")
    .delete()
    .eq("id", id)
    .eq("user_id", currentUser.id);

  if (error) {
    alert("تعذّر الحذف: " + error.message);
    return;
  }

  alert("تم حذف الإعلان.");
  await loadListings();
}

// ======================
// معاينة الصور
// ======================

$("listingImage").addEventListener("change", () => {
  const file = $("listingImage").files?.[0];
  const preview = $("imagePreview");

  if (!file) {
    preview.hidden = true;
    preview.removeAttribute("src");
    return;
  }

  if (!file.type.startsWith("image/")) {
    say("listingMessage", "اختاري ملف صورة فقط.");
    $("listingImage").value = "";
    preview.hidden = true;
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    say("listingMessage", "اختاري صورة أقل من 5 ميغابايت.");
    $("listingImage").value = "";
    preview.hidden = true;
    return;
  }

  preview.src = URL.createObjectURL(file);
  preview.hidden = false;
  say("listingMessage", "تم اختيار الصورة.");
});

// ======================
// حفظ الإعلان
// ======================

$("saveListing").onclick = async () => {
  if (!currentUser) {
    say("listingMessage", "سجّلي الدخول أولاً.");
    return;
  }

  const payload = {
    title: $("title").value.trim(),
    description: $("description").value.trim(),
    price: $("price").value ? Number($("price").value) : null,
    country: $("country").value.trim(),
    category_id: $("category").value,
    user_id: currentUser.id,
    status: "active"
  };

  if (!payload.title) {
    say("listingMessage", "اكتبي عنوان الإعلان.");
    return;
  }

  if (!payload.category_id) {
    say("listingMessage", "اختاري قسم الإعلان.");
    return;
  }

  const file = $("listingImage").files?.[0];
  const button = $("saveListing");
  button.disabled = true;

  try {
    if (file) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${currentUser.id}/${Date.now()}-${safeName}`;

      const { erro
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

const result = editingListingId
  ? await supabase.from("listings")
      .update(payload)
      .eq("id", editingListingId)
      .eq("user_id", currentUser.id)
  : await supabase.from("listings").insert(payload);

if (result.error) throw result.error;

say("listingMessage", editingListingId
  ? "تم تعديل الإعلان بنجاح!"
  : "تم نشر الإعلان بنجاح!");

editingListingId = null;
close("listingDialog");
await loadListings();

} catch (error) {
  say("listingMessage", "ما قدرنا نحفظ الإعلان: " + (error.message || "خطأ غير معروف"));
} finally {
  button.disabled = false;
}
};

// ======================
// تشغيل التطبيق
// ======================

async function startApp() {
  const { data, error } = await supabase.auth.getSession();

  currentUser = data.session?.user || null;

  $("connection").textContent = error
    ? "تعذّر الاتصال"
    : currentUser ? "متصل بالحساب" : "قاعدة البيانات جاهزة";

  await updateAccountButtons();
  await loadCategories();
  await loadListings();
}

startApp();
