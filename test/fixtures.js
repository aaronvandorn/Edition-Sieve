// Trimmed copies of Amazon's markup patterns (current and older layouts).
exports.penguinProduct = `<!doctype html><html><body>
<input type="hidden" id="ASIN" value="B002RI99IM">
<span id="productTitle"> Pride and Prejudice (Penguin Classics) </span>
<div id="bylineInfo" class="a-section">
  <span class="author notFaded"><a class="a-link-normal" href="/e/B000AP9A6K">Jane Austen</a>
    <span class="contribution"><span class="a-color-secondary">(Author),</span></span></span>
  <span class="author notFaded"><a class="a-link-normal" href="/e/X">Vivien Jones</a>
    <span class="contribution"><span class="a-color-secondary">(Editor, Introduction),</span></span></span>
  <span class="author notFaded"><a class="a-link-normal" href="/e/Y">Tony Tanner</a>
    <span class="contribution"><span class="a-color-secondary">(Introduction)</span></span></span>
</div>
<div id="tmmSwatches"><ul><li class="swatchElement selected"><span class="a-color-price">$9.99</span></li></ul></div>
<div id="rich_product_information">
  <div id="rpi-attribute-book_details-series" class="rpi-attribute-content">
    <div class="rpi-attribute-label"><span>Part of series</span></div>
    <div class="rpi-attribute-value"><span>Book 12 of 1300: Penguin Classics</span></div></div>
  <div id="rpi-attribute-book_details-publisher" class="rpi-attribute-content">
    <div class="rpi-attribute-label"><span>Publisher</span></div>
    <div class="rpi-attribute-value"><span>Penguin Classics</span></div></div>
</div>
</body></html>`;

exports.spamProduct = `<!doctype html><html><body>
<span id="productTitle">Pride and Prejudice (Annotated): The Original 1813 Classic Edition with Illustrations</span>
<div id="bylineInfo"><span class="author"><a href="#">Jane Austen</a>
  <span class="contribution"><span>(Author)</span></span></span></div>
<div id="detailBulletsWrapper_feature_div"><div id="detailBullets_feature_div"><ul>
  <li><span class="a-list-item"><span class="a-text-bold">ASIN &rlm; : &lrm;</span> <span>B0SPAM0001</span></span></li>
  <li><span class="a-list-item"><span class="a-text-bold">Publisher &rlm; : &lrm;</span> <span>Independently published (January 3, 2023)</span></span></li>
  <li><span class="a-list-item"><span class="a-text-bold">Language &rlm; : &lrm;</span> <span>English</span></span></li>
</ul></div></div>
</body></html>`;

exports.noPublisherProduct = `<!doctype html><html><body>
<span id="productTitle">Moby Dick</span>
<div id="bylineInfo"><span class="author"><a href="#">Herman Melville</a>
  <span class="contribution"><span>(Author)</span></span></span></div>
<div id="detailBullets_feature_div"><ul>
  <li><span class="a-list-item"><span class="a-text-bold">ASIN &rlm; : &lrm;</span> <span>B0NOPUB001</span></span></li>
</ul></div>
</body></html>`;

exports.tableProduct = `<!doctype html><html><body>
<span id="productTitle">Crime and Punishment</span>
<div id="bylineInfo">by Fyodor Dostoevsky (Author), Oliver Ready (Translator)</div>
<table id="productDetailsTable"><tr><th>Publisher</th><td>Penguin Books; Reprint edition (2015)</td></tr></table>
</body></html>`;

exports.captcha = `<!doctype html><html><body>
<h4>Enter the characters you see below</h4>
<form method="get" action="/errors/validateCaptcha"><input name="field-keywords"></form>
</body></html>`;

function result(asin, title, price, extra = '') {
  return `<div data-asin="${asin}" data-component-type="s-search-result" class="s-result-item">
    <div class="puis-card">
      <a class="a-link-normal s-line-clamp-2" href="/dp/${asin}"><h2 class="a-size-medium"><span>${title}</span></h2></a>
      ${extra}
      <span class="a-price"><span class="a-offscreen">${price}</span><span aria-hidden="true">${price}</span></span>
    </div></div>`;
}

exports.searchPage = `<!doctype html><html><head></head><body>
<div class="s-main-slot s-result-list">
  <div data-asin="" class="s-result-item">header widget</div>
  ${result('B0SPAM0001', 'Pride and Prejudice (Annotated)', '$0.99')}
  ${result('B002RI99IM', 'Pride and Prejudice (Penguin Classics)', '$9.99',
    '<span class="a-price"><span class="a-offscreen">$0.00</span></span><span>Free with Kindle Unlimited</span>')}
  ${result('B0NOPUB001', 'Moby Dick', '$2.99')}
  ${result('B0BROKEN01', 'Some Book', '$4.99')}
</div></body></html>`;

exports.aiProduct = `<!doctype html><html><body>
<span id="productTitle">Jane Eyre (AI-Illustrated Deluxe Edition)</span>
<div id="bylineInfo"><span class="author"><a href="#">Charlotte Brontë</a>
  <span class="contribution"><span>(Author)</span></span></span></div>
<div id="tmmSwatches"><ul><li><span>Audible Audiobook</span><span>Virtual Voice</span></li></ul></div>
<div id="bookDescription_feature_div"><div class="a-expander-content"><span>
✨ Embark on an unforgettable journey with this timeless masterpiece! Delve into the rich tapestry of
Victorian England. Whether you're a lifelong reader or new to the classics, this meticulously crafted
edition is a testament to Brontë's enduring legacy. 📚</span></div></div>
<div id="detailBullets_feature_div"><ul>
  <li><span class="a-list-item"><span class="a-text-bold">Publisher &rlm; : &lrm;</span> <span>Golden Quill House (May 2, 2024)</span></span></li>
</ul></div>
</body></html>`;

exports.blurbyPenguin = `<!doctype html><html><body>
<span id="productTitle">Jane Eyre (Penguin Classics)</span>
<div id="bylineInfo"><span class="author"><a href="#">Charlotte Brontë</a><span class="contribution"><span>(Author),</span></span></span>
 <span class="author"><a href="#">Stevie Davies</a><span class="contribution"><span>(Introduction)</span></span></span></div>
<div id="bookDescription_feature_div"><div class="a-expander-content"><span>
A timeless masterpiece and a testament to Brontë's enduring legacy: delve into this captivating tale of an orphan governess.</span></div></div>
<div id="rpi-attribute-book_details-publisher"><div class="rpi-attribute-label"><span>Publisher</span></div><div class="rpi-attribute-value"><span>Penguin Classics</span></div></div>
</body></html>`;
