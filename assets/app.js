/* ============================================================
   Kris送货上门 · 商品详情 / 图片浏览 / 促销价
   · 整张卡片可点击
   · 卡片的 data-gallery 是详情图集，可左右切换
   · 价格由 data-price + data-discount 自动计算最终促销价；
     页面只显示原价（划掉）与最终价
   · 个别商品可用 data-final-price 直接指定最终价
   · 没有原价对比的商品用 data-sale-price 只显示促销价，角标显示 SALE
   · 角标按实际原价与最终价计算总折扣
   · 原价后统一标注 +tax（价格未含税）
   · 售罄商品自动排在商品列表最后
   ============================================================ */
(function () {
  'use strict';

  const modal = document.getElementById('modal');
  if (!modal) return;

  const el = {
    thumb: document.getElementById('modalThumb'),
    image: document.getElementById('modalImage'),
    prev: document.getElementById('modalPrev'),
    next: document.getElementById('modalNext'),
    count: document.getElementById('modalCount'),
    brand: document.getElementById('modalBrand'),
    title: document.getElementById('modalTitle'),
    type: document.getElementById('modalType'),
    stock: document.getElementById('modalStock'),
    used: document.getElementById('modalUsed'),
    price: document.getElementById('modalPrice'),
    off: document.getElementById('modalOff'),
    sizes: document.getElementById('modalSizes'),
    colors: document.getElementById('modalColors'),
    features: document.getElementById('modalFeatures'),
    note: document.getElementById('modalNote'),
    close: modal.querySelector('.modal__close')
  };

  const XMAS_EXTRA = 10; // 内部自动计算加成（没有 data-final-price 的商品使用）
  const IS_EN = (document.documentElement.lang || '').toLowerCase().indexOf('en') === 0;

  const UI = IS_EN ? {
    original: 'Original',
    christmas: '🎄 Christmas',
    fromPrefix: 'from ',
    fromSuffix: '',
    ask: 'Ask for price',
    extraOff: '🎄 Christmas Sale'
  } : {
    original: '原价',
    christmas: '🎄 圣诞价',
    fromPrefix: '',
    fromSuffix: ' 起',
    ask: '问价',
    extraOff: '🎄 圣诞大促销'
  };

  const stockText = IS_EN ? {
    instock: 'In stock',
    last: 'Only 1 left',
    soldout: 'Sold out'
  } : {
    instock: '现货',
    last: '仅剩 1 件',
    soldout: '已售罄'
  };


  let lastTrigger = null;
  let gallery = [];
  let imageIndex = 0;
  let altBase = '';

  function getText(card, selector) {
    const node = card.querySelector(selector);
    return node ? node.textContent.trim() : '';
  }

  // 数字格式化：1,046.5 / 897
  function money(value) {
    const rounded = Math.round(value * 100) / 100;
    let text = rounded.toFixed(2);
    if (text.slice(-3) === '.00') text = text.slice(0, -3);
    const parts = text.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.length > 1 ? parts[0] + '.' + parts[1] : parts[0];
  }

  // 百分比最多保留 1 位小数：30 / 35.4 / 40
  function percentText(value) {
    const rounded = Math.round(value * 10) / 10;
    return rounded % 1 === 0 ? String(rounded) : rounded.toFixed(1);
  }

  // 角标显示总折扣：按实际原价与最终圣诞价计算
  function setTotalDiscountBadge(card, price, discountA, discountB, finalOverride) {
    const badge = card.querySelector('.badge--off');
    if (!badge) return;

    if (isFinite(finalOverride) && finalOverride > 0) {
      const actual = ((price - finalOverride) / price) * 100;
      badge.textContent = percentText(actual) + '% OFF';
      return;
    }

    const low = Math.min(discountA, discountB) + XMAS_EXTRA;
    const high = Math.max(discountA, discountB) + XMAS_EXTRA;
    const isRange = Math.abs(high - low) > 0.004;

    badge.textContent = isRange
      ? percentText(low) + '–' + percentText(high) + '% OFF'
      : percentText(high) + '% OFF';
  }

  // 生成卡片价格区：原价（划掉）+ 最终促销价
  function priceHtml(price, discountA, discountB, finalOverride) {
    const low = Math.min(discountA, discountB);
    const high = Math.max(discountA, discountB);
    const finalLow = price * (1 - (high + XMAS_EXTRA) / 100);
    const finalHigh = price * (1 - (low + XMAS_EXTRA) / 100);
    const isRange = Math.abs(finalLow - finalHigh) > 0.004;

    const finalText = isFinite(finalOverride) && finalOverride > 0
      ? money(finalOverride)
      : (isRange ? UI.fromPrefix + money(finalLow) + UI.fromSuffix : money(finalLow));

    return '' +
      '<div class="price__left">' +
        '<div class="price__was">' +
          '<span class="price__label">' + UI.original + '</span>' +
          '<span class="price__value">' +
            '<span class="price__strike">' + money(price) + '</span>' +
            '<span class="price__tax">+tax</span>' +
          '</span>' +
        '</div>' +
      '</div>' +
      '<div class="price__right">' +
        '<div class="price__now">' +
          '<span class="price__tag">' + UI.christmas + '</span>' +
          '<span class="price__amount">' + finalText + '</span>' +
          '<small>CAD</small>' +
        '</div>' +
      '</div>';
  }

  // 无原价对比的商品：只显示一个促销价
  function saleOnlyPriceHtml(price) {
    return '' +
      '<div class="price__left"></div>' +
      '<div class="price__right">' +
        '<div class="price__now">' +
          '<span class="price__tag">' + UI.christmas + '</span>' +
          '<span class="price__amount">' + money(price) + '</span>' +
          '<small>CAD</small>' +
        '</div>' +
      '</div>';
  }

  function setSaleBadge(card) {
    const badge = card.querySelector('.badge--off');
    if (badge) badge.textContent = 'SALE';
  }

  // 页面加载时计算所有卡片价格
  function initPrices() {
    document.querySelectorAll('.card[data-price], .card[data-sale-price]').forEach(function (card) {
      const box = card.querySelector('[data-pricebox]');
      if (!box) return;

      const price = parseFloat(card.dataset.price);
      const salePrice = parseFloat(card.dataset.salePrice);

      if ((!isFinite(price) || price <= 0) && isFinite(salePrice) && salePrice > 0) {
        box.innerHTML = saleOnlyPriceHtml(salePrice);
        setSaleBadge(card);
        return;
      }

      if (!isFinite(price) || price <= 0) {
        box.innerHTML = '<div class="price__left"></div><div class="price__right"><div class="price__now"><span class="price__amount">' + UI.ask + '</span></div></div>';
        return;
      }

      const discount = parseFloat(card.dataset.discount) || 0;
      const discountMax = parseFloat(card.dataset.discountMax) || discount;
      const finalOverride = parseFloat(card.dataset.finalPrice);
      box.innerHTML = priceHtml(price, discount, discountMax, finalOverride);
      setTotalDiscountBadge(card, price, discount, discountMax, finalOverride);
    });
  }


  function isSoldOut(card) {
    return card.dataset.stock === 'soldout' || card.classList.contains('card--soldout');
  }

  // 售罄商品统一排到商品列表最后
  function sortSoldOutLast() {
    document.querySelectorAll('.product-grid').forEach(function (grid) {
      const cards = Array.prototype.slice.call(grid.querySelectorAll('.card'));
      if (!cards.length) return;

      const sorted = cards.filter(function (card) { return !isSoldOut(card); })
        .concat(cards.filter(function (card) { return isSoldOut(card); }));
      const changed = sorted.some(function (card, index) {
        return card !== cards[index];
      });
      if (!changed) return;

      sorted.forEach(function (card) { grid.appendChild(card); });
    });
  }


  function renderImage() {
    if (!gallery.length) {
      el.image.removeAttribute('src');
      return;
    }

    el.image.src = gallery[imageIndex];
    el.image.alt = gallery.length > 1
      ? altBase + '（' + (imageIndex + 1) + '/' + gallery.length + '）'
      : altBase;

    const multiple = gallery.length > 1;
    el.prev.hidden = !multiple;
    el.next.hidden = !multiple;
    el.count.hidden = !multiple;
    if (multiple) {
      el.count.textContent = (imageIndex + 1) + ' / ' + gallery.length;
    }
  }

  function step(delta) {
    if (gallery.length < 2) return;
    imageIndex = (imageIndex + delta + gallery.length) % gallery.length;
    renderImage();
  }

  function openModal(card, trigger) {
    const stock = card.dataset.stock || 'instock';
    const mainImage = card.querySelector('.card__thumb img');
    const mainSrc = mainImage ? mainImage.getAttribute('src') : '';
    const galleryList = (card.dataset.gallery || '')
      .split('|')
      .map(function (item) { return item.trim(); })
      .filter(Boolean);

    gallery = galleryList.length ? galleryList : (mainSrc ? [mainSrc] : []);
    imageIndex = 0;
    altBase = mainImage ? mainImage.alt : getText(card, '.card__name');

    el.thumb.classList.toggle('is-soldout', stock === 'soldout');
    renderImage();

    el.brand.textContent = getText(card, '.card__brand');
    el.title.textContent = getText(card, '.card__name');
    el.type.textContent = getText(card, '.card__type');

    // 直接复用卡片上已经算好的价格区
    const pricebox = card.querySelector('[data-pricebox]');
    el.price.innerHTML = pricebox ? pricebox.innerHTML : '';

    // 把促销标签放到右侧价格块里、最终价的左边；问价商品不显示该标签
    const priceValue = parseFloat(card.dataset.price);
    const salePriceValue = parseFloat(card.dataset.salePrice);
    const hasPrice = (isFinite(priceValue) && priceValue > 0) ||
      (isFinite(salePriceValue) && salePriceValue > 0);
    el.off.textContent = UI.extraOff;
    el.off.classList.toggle('is-hidden', !hasPrice);
    const priceRight = el.price.querySelector('.price__right');
    if (hasPrice && priceRight && el.off) {
      priceRight.prepend(el.off);
    }

    el.stock.textContent = stockText[stock] || stockText.instock;
    el.stock.classList.toggle('is-soldout', stock === 'soldout');
    el.used.classList.toggle('is-hidden', card.dataset.used !== 'true');

    el.sizes.textContent = card.dataset.sizes || '—';
    el.colors.textContent = card.dataset.colors || '—';

    el.features.innerHTML = '';
    (card.dataset.features || '')
      .split('|')
      .map(function (item) { return item.trim(); })
      .filter(Boolean)
      .forEach(function (item) {
        const li = document.createElement('li');
        li.textContent = item;
        el.features.appendChild(li);
      });

    el.note.textContent = card.dataset.note || '';

    lastTrigger = trigger || null;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    if (el.close) el.close.focus();
  }

  function closeModal() {
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (lastTrigger) lastTrigger.focus();
    lastTrigger = null;
  }

  // 整张卡片点击
  document.querySelectorAll('.card').forEach(function (card) {
    card.addEventListener('click', function (event) {
      if (event.target.closest('a')) return;
      openModal(card, card.querySelector('.card__btn'));
    });
  });

  el.prev.addEventListener('click', function () { step(-1); });
  el.next.addEventListener('click', function () { step(1); });

  modal.querySelectorAll('[data-close]').forEach(function (node) {
    node.addEventListener('click', closeModal);
  });

  document.addEventListener('keydown', function (event) {
    if (!modal.classList.contains('is-open')) return;

    if (event.key === 'Escape') {
      closeModal();
    } else if (event.key === 'ArrowLeft') {
      step(-1);
    } else if (event.key === 'ArrowRight') {
      step(1);
    }
  });

  let touchStartX = null;
  el.thumb.addEventListener('touchstart', function (event) {
    touchStartX = event.touches[0].clientX;
  }, { passive: true });

  el.thumb.addEventListener('touchend', function (event) {
    if (touchStartX === null) return;
    const deltaX = event.changedTouches[0].clientX - touchStartX;
    if (Math.abs(deltaX) > 40) {
      step(deltaX < 0 ? 1 : -1);
    }
    touchStartX = null;
  }, { passive: true });

  el.image.addEventListener('dragstart', function (event) {
    event.preventDefault();
  });

  initPrices();
  sortSoldOutLast();
})();
