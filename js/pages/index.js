// 상품 목록 페이지
import { publicSupabase } from "../supabase.js";
import { renderHeader, escapeHtml } from "../auth.js";
import { won, loadError } from "../format.js";

renderHeader();

const list = document.getElementById("products");
const errorBox = document.getElementById("error");

const { data: products, error } = await publicSupabase
  .from("products")
  .select("id, name, price, image_url")
  .order("id");

if (error) {
  errorBox.textContent = loadError("상품을", error);
  errorBox.classList.remove("hidden");
  list.innerHTML = "";
} else if (!products.length) {
  list.innerHTML = `<p class="muted">등록된 상품이 없습니다.</p>`;
} else {
  list.innerHTML = products.map((p) => `
    <a class="product-card" href="product.html?id=${p.id}">
      <img src="${escapeHtml(p.image_url ?? "")}" alt="${escapeHtml(p.name)}" loading="lazy" />
      <div class="info">
        <div class="name">${escapeHtml(p.name)}</div>
        <div class="price">${won(p.price)}</div>
      </div>
    </a>`).join("");
}
