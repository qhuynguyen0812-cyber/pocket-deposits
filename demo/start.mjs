import {example, timeline, byDay} from "./lesson.mjs";
const $ = id => document.getElementById(id);
const put = (id, text) => { $(id).textContent = text; };
const article = document.querySelector("article");
const lang = new URLSearchParams(location.search).get("lang") === "vi" ? "vi" : "en";
const vi = lang === "vi";
const t = (en, vn) => vi ? vn : en;
const number = n => new Intl.NumberFormat(vi ? "vi-VN" : "en-US", {maximumFractionDigits:0}).format(n);
const vnd = n => number(n) + " ₫";
const digits = s => vi ? s.replace(".", ",") : s;

function show(data) {
  const amount = digits(data.deposit);
  const unit = digits(data.precise[1].split(" ")[0]);
  put("stamp", t("Solana  /  Saved example  /  11 Dec 2026", "Solana  /  Ví dụ đã lưu  /  11.12.2026"));
  put("title", t("Two zeros. Only one empty account.", "Cùng hiện 0,00. Chỉ một tài khoản trống."));
  put("intro", t(
    "A wallet can keep a small SOL deposit in each token account, even after you sell the tokens. Try this example without connecting a wallet.",
    "Sau khi bán hết token, tài khoản vẫn có thể giữ một khoản đặt cọc bằng SOL, đồng tiền của mạng Solana. Thử ví dụ này mà không cần kết nối ví."
  ));
  put("pick", t("Can you tell which one is empty?", "Bạn đoán tài khoản nào đã hết token?"));
  put("lesson", t(
    "Both held " + amount + " SOL each. Only JitoSOL was empty. The USDC account still held " + unit + " USDC. Rounding hid that tiny balance, so we leave its deposit out.",
    "Mỗi tài khoản đều giữ " + amount + " SOL đặt cọc. Chỉ tài khoản JitoSOL đã hết token. Tài khoản USDC còn " + unit + " USDC, quá ít để hiện khi làm tròn. Vì vậy ta loại khoản đặt cọc của nó khỏi phép tính."
  ));
  put("proof", t("Both accounts checked at finalized Solana slot ", "Cả hai tài khoản được kiểm tra tại cùng mốc xác nhận Solana ") + data.slot + ".");
  put("countTitle", t("Would the deposits be worth a closer look?", "Tổng tiền đặt cọc có đáng để xem lại?"));
  put("explain", t(
    "Six of 41 accounts were empty and passed the checks. Pick a minimum, then set one deposit aside if you plan to use that account again.",
    "Trong 41 tài khoản, 6 tài khoản trống và đủ điều kiện tính. Chọn mức tối thiểu rồi thử giữ lại một khoản nếu bạn định dùng tài khoản đó lần nữa."
  ));
  put("legend", t("My minimum before fees", "Mức tối thiểu trước phí"));
  put("low", vnd(15000));
  put("high", vnd(20000));
  put("setText", t("Set aside the JitoSOL deposit", "Giữ lại tiền đặt cọc của tài khoản JitoSOL"));
  put("boundary", t(
    "We applied one fixed SOL amount to a week of recorded prices. The wallet may have held different amounts then. This preview leaves all accounts untouched.",
    "Ví dụ dùng một lượng SOL cố định với các mức giá đã ghi trong tuần. Số dư thực tế từng ngày có thể khác. Bản thử này không thay đổi số dư của bạn."
  ));
  put("source", t("View saved data", "Xem dữ liệu gốc"));
  put("next", t("Start a new comparison in the full demo →", "So sánh lại trong bản đầy đủ (tiếng Anh) →"));

  function update() {
    const limit = Number(document.querySelector("[name=limit]:checked").value);
    const keep = $("keep").checked;
    const result = timeline(data, limit, keep);
    const other = timeline(data, limit, !keep);
    const total = result.hits.length;
    const n = keep ? 5 : 6;
    put("summary", n + t(" accounts", " tài khoản") + " · " + digits(result.amount) + " SOL");
    put("count", t(result.count + " of " + total + " prices met " + vnd(limit),
      "Đạt " + vnd(limit) + " trong " + result.count + "/" + total + " lần ghi giá"));
    put("compare", t(
      (keep ? "With all six" : "Without JitoSOL") + ", the count would be " + other.count + ".",
      (keep ? "Nếu tính cả sáu tài khoản" : "Nếu giữ lại JitoSOL") + " thì có " + other.count + " lần đạt."
    ));
    put("range", t("Approximate range ", "Khoảng giá trị ước tính ") + vnd(result.lo) + " – " + vnd(result.hi));
    put("meaning", t(
      "Each dot is one CoinGecko price, in time order. Gold means the amount reached your minimum. Dates are UTC.",
      "Mỗi chấm là một lần CoinGecko ghi giá, xếp theo thời gian. Chấm vàng là lần đạt mức bạn chọn. Ngày tính theo giờ UTC."
    ));
    const format = new Intl.DateTimeFormat(vi ? "vi-VN" : "en-GB", {day:"numeric", month:vi ? "numeric" : "short", timeZone:"UTC"});
    $("dots").replaceChildren(...byDay(data, result.hits).map(({time, flags}) => {
      const row = document.createElement("div");
      const day = document.createElement("span");
      const marks = document.createElement("span");
      const tally = document.createElement("span");
      day.textContent = format.format(time);
      marks.setAttribute("aria-hidden","true");
      for (const hit of flags) {
        const dot = document.createElement("b");
        dot.toggleAttribute("data-hit", hit);
        marks.append(dot);
      }
      tally.textContent = flags.filter(Boolean).length + "/" + flags.length;
      row.append(day, marks, tally);
      return row;
    }));
  }

  function reveal(open) {
    $("reveal").setAttribute("aria-expanded", String(open));
    $("answer").hidden = $("week").hidden = !open;
    put("reveal", open ? t("Show rounded balances", "Xem số đã làm tròn") : t("Reveal exact balances", "Xem số dư chính xác"));
    for (const [i,id] of ["left","right"].entries()) {
      put(id, open ? digits(data.precise[i].split(" ")[0]) : digits("0.00"));
    }
    put("leftWhy", open ? t("Empty · counted", "Trống · tính") : "");
    put("rightWhy", open ? t("Still holds USDC · skipped", "Còn USDC · bỏ qua") : "");
    if (open) update();
  }
  $("reveal").addEventListener("click", () => reveal($("answer").hidden));
  $("week").addEventListener("change", update);
  reveal(false);
  $("opening").hidden = true;
  article.hidden = false;
}

document.documentElement.lang = lang;
document.title = t("Two zero balances", "Hai số dư bằng 0?") + " · Pocket Deposits";
document.querySelector("nav").setAttribute("aria-label", t("Language", "Ngôn ngữ"));
$(lang).setAttribute("aria-current", "page");
put("opening", t("Loading saved example…", "Đang mở ví dụ đã lưu…"));
try {
  const response = await fetch("./sample.json", {credentials:"omit", redirect:"error", signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw Error("snapshot");
  show(await example(await response.arrayBuffer()));
} catch {
  put("opening", t("We couldn't verify the saved example. ", "Chưa xác minh được dữ liệu ví dụ. "));
  const back = document.createElement("a");
  back.href = "./";
  back.textContent = t("Return to Pocket Deposits", "Về trang Pocket Deposits");
  $("opening").append(back);
}
