/*
 * InstaGallery storefront renderer (theme app extension asset).
 * Each widget is queued by snippets/instafeed-widget.liquid:
 *   window.InstafeedQueue.push([rootId, forcedLayout])
 * This file renders every queued widget, and any pushed later.
 */
(function () {
  // Loaded twice (several widgets on one page): the first copy already runs.
  if (window.InstafeedQueue && !Array.isArray(window.InstafeedQueue)) return;

  function initInstafeed(rootId, forcedLayoutArg) {
    var root = document.getElementById(rootId);
    // Each widget renders once, even if the snippet is on the page twice.
    if (!root || root.getAttribute('data-instafeed-ready')) return;
    root.setAttribute('data-instafeed-ready', '1');
    // Set by the app embed: always render this layout (e.g. "floating"),
    // whatever layout the feed itself uses.
    var forcedLayout = forcedLayoutArg || '';
    var spacingMap = { none: 0, small: 8, medium: 16, large: 24 };
    var sizeMap = { small: 80, medium: 140, large: 220, xlarge: 300 };
    var allPosts = [];
    // Product popup editor settings ({ desktop, mobile }); null = default look.
    var popupSettings = null;
    // Analytics: the feed this widget shows (set once the posts load).
    var trackFeedId = '';
    function trackEvent(name, extra) {
      var event = { e: name, f: trackFeedId };
      if (extra) {
        for (var key in extra) {
          if (Object.prototype.hasOwnProperty.call(extra, key)) event[key] = extra[key];
        }
      }
      track(event);
    }
    // The post a product card / button belongs to (data-ig-post on its list or popup).
    function postIdFor(node) {
      var holder = node && node.closest ? node.closest('[data-ig-post]') : null;
      return holder ? holder.getAttribute('data-ig-post') : '';
    }
    // Counted once per page view, when at least a quarter of the feed is on screen.
    function trackViewOnce(target) {
      if (!('IntersectionObserver' in window)) {
        trackEvent('view');
        return;
      }
      var observer = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            observer.disconnect();
            trackEvent('view');
            return;
          }
        }
      }, { threshold: 0.25 });
      observer.observe(target);
    }

    var STOREFRONT_I18N = {
      en: {
        adding: 'Adding...',
        added: 'Added!',
        quantity: 'Quantity',
        soldOut: 'Sold out',
        error: 'Error',
        shopNow: 'Shop now',
        shopCollection: 'Shop collection',
        collectionLabel: 'Collection',
        addToCart: 'Add to cart',
        ratingLabel: 'Rated {rating} out of 5, {count} reviews',
        viewOriginal: 'View original',
        noPosts: 'No Instagram posts yet.',
        unableToLoad: 'Unable to load Instagram feed.',
        view: 'View',
        shopTheLook: 'Shop the look',
        more: 'more',
        less: 'less',
        viewOnInstagram: 'View on Instagram',
        close: 'Close',
        previous: 'Previous',
        next: 'Next',
        pause: 'Pause',
        play: 'Play',
        follow: 'Follow',
        followers: 'Followers',
        postsLabel: 'Posts',
        followUs: 'Follow us on Instagram',
        mute: 'Mute',
        unmute: 'Unmute',
        shop: 'Shop',
        videoLabel: 'Video',
      },
      de: {
        adding: 'Wird hinzugefügt...',
        added: 'Hinzugefügt!',
        quantity: 'Menge',
        soldOut: 'Ausverkauft',
        error: 'Fehler',
        shopNow: 'Jetzt einkaufen',
        shopCollection: 'Kollektion ansehen',
        collectionLabel: 'Kollektion',
        addToCart: 'In den Warenkorb',
        ratingLabel: 'Bewertet mit {rating} von 5, {count} Bewertungen',
        viewOriginal: 'Original ansehen',
        noPosts: 'Noch keine Instagram-Beiträge.',
        unableToLoad: 'Instagram-Feed konnte nicht geladen werden.',
        view: 'Ansehen',
        shopTheLook: 'Shop the Look',
        more: 'mehr',
        less: 'weniger',
        viewOnInstagram: 'Auf Instagram ansehen',
        close: 'Schließen',
        previous: 'Zurück',
        next: 'Weiter',
        pause: 'Pause',
        play: 'Abspielen',
        follow: 'Folgen',
        followers: 'Follower',
        postsLabel: 'Beiträge',
        followUs: 'Folge uns auf Instagram',
        mute: 'Ton aus',
        unmute: 'Ton an',
        shop: 'Shoppen',
        videoLabel: 'Video',
      },
      es: {
        adding: 'Agregando...',
        added: '¡Agregado!',
        quantity: 'Cantidad',
        soldOut: 'Agotado',
        error: 'Error',
        shopNow: 'Comprar ahora',
        shopCollection: 'Ver colección',
        collectionLabel: 'Colección',
        addToCart: 'Agregar al carrito',
        ratingLabel: 'Valoración de {rating} sobre 5, {count} reseñas',
        viewOriginal: 'Ver original',
        noPosts: 'Aún no hay publicaciones de Instagram.',
        unableToLoad: 'No se pudo cargar el feed de Instagram.',
        view: 'Ver',
        shopTheLook: 'Compra el look',
        more: 'más',
        less: 'menos',
        viewOnInstagram: 'Ver en Instagram',
        close: 'Cerrar',
        previous: 'Anterior',
        next: 'Siguiente',
        pause: 'Pausa',
        play: 'Reproducir',
        follow: 'Seguir',
        followers: 'Seguidores',
        postsLabel: 'Publicaciones',
        followUs: 'Síguenos en Instagram',
        mute: 'Silenciar',
        unmute: 'Activar sonido',
        shop: 'Comprar',
        videoLabel: 'Video',
      },
      fr: {
        adding: 'Ajout...',
        added: 'Ajouté !',
        quantity: 'Quantité',
        soldOut: 'Épuisé',
        error: 'Erreur',
        shopNow: 'Acheter',
        shopCollection: 'Voir la collection',
        collectionLabel: 'Collection',
        addToCart: 'Ajouter au panier',
        ratingLabel: 'Noté {rating} sur 5, {count} avis',
        viewOriginal: 'Voir l\'original',
        noPosts: 'Aucune publication Instagram pour le moment.',
        unableToLoad: 'Impossible de charger le flux Instagram.',
        view: 'Voir',
        shopTheLook: 'Shopper le look',
        more: 'plus',
        less: 'moins',
        viewOnInstagram: 'Voir sur Instagram',
        close: 'Fermer',
        previous: 'Précédent',
        next: 'Suivant',
        pause: 'Pause',
        play: 'Lecture',
        follow: 'Suivre',
        followers: 'Abonnés',
        postsLabel: 'Publications',
        followUs: 'Suivez-nous sur Instagram',
        mute: 'Couper le son',
        unmute: 'Activer le son',
        shop: 'Acheter',
        videoLabel: 'Vidéo',
      },
      it: {
        adding: 'Aggiunta in corso...',
        added: 'Aggiunto!',
        quantity: 'Quantità',
        soldOut: 'Esaurito',
        error: 'Errore',
        shopNow: 'Acquista ora',
        shopCollection: 'Vedi collezione',
        collectionLabel: 'Collezione',
        addToCart: 'Aggiungi al carrello',
        ratingLabel: 'Valutato {rating} su 5, {count} recensioni',
        viewOriginal: 'Visualizza originale',
        noPosts: 'Ancora nessun post di Instagram.',
        unableToLoad: 'Impossibile caricare il feed di Instagram.',
        view: 'Vedi',
        shopTheLook: 'Acquista il look',
        more: 'altro',
        less: 'meno',
        viewOnInstagram: 'Vedi su Instagram',
        close: 'Chiudi',
        previous: 'Precedente',
        next: 'Successivo',
        pause: 'Pausa',
        play: 'Riproduci',
        follow: 'Segui',
        followers: 'Follower',
        postsLabel: 'Post',
        followUs: 'Seguici su Instagram',
        mute: 'Disattiva audio',
        unmute: 'Attiva audio',
        shop: 'Acquista',
        videoLabel: 'Video',
      },
      'pt-BR': {
        adding: 'Adicionando...',
        added: 'Adicionado!',
        quantity: 'Quantidade',
        soldOut: 'Esgotado',
        error: 'Erro',
        shopNow: 'Comprar agora',
        shopCollection: 'Ver coleção',
        collectionLabel: 'Coleção',
        addToCart: 'Adicionar ao carrinho',
        ratingLabel: 'Avaliação {rating} de 5, {count} avaliações',
        viewOriginal: 'Ver original',
        noPosts: 'Ainda não há publicações do Instagram.',
        unableToLoad: 'Não foi possível carregar o feed do Instagram.',
        view: 'Ver',
        shopTheLook: 'Compre o look',
        more: 'mais',
        less: 'menos',
        viewOnInstagram: 'Ver no Instagram',
        close: 'Fechar',
        previous: 'Anterior',
        next: 'Próximo',
        pause: 'Pausar',
        play: 'Reproduzir',
        follow: 'Seguir',
        followers: 'Seguidores',
        postsLabel: 'Publicações',
        followUs: 'Siga-nos no Instagram',
        mute: 'Silenciar',
        unmute: 'Ativar som',
        shop: 'Comprar',
        videoLabel: 'Vídeo',
      },
      'pt-PT': {
        adding: 'A adicionar...',
        added: 'Adicionado!',
        quantity: 'Quantidade',
        soldOut: 'Esgotado',
        error: 'Erro',
        shopNow: 'Comprar agora',
        shopCollection: 'Ver coleção',
        collectionLabel: 'Coleção',
        addToCart: 'Adicionar ao carrinho',
        ratingLabel: 'Classificação {rating} de 5, {count} avaliações',
        viewOriginal: 'Ver original',
        noPosts: 'Ainda não existem publicações do Instagram.',
        unableToLoad: 'Não foi possível carregar o feed do Instagram.',
        view: 'Ver',
        shopTheLook: 'Compre o look',
        more: 'mais',
        less: 'menos',
        viewOnInstagram: 'Ver no Instagram',
        close: 'Fechar',
        previous: 'Anterior',
        next: 'Seguinte',
        pause: 'Pausa',
        play: 'Reproduzir',
        follow: 'Seguir',
        followers: 'Seguidores',
        postsLabel: 'Publicações',
        followUs: 'Siga-nos no Instagram',
        mute: 'Desativar som',
        unmute: 'Ativar som',
        shop: 'Comprar',
        videoLabel: 'Vídeo',
      },
      ja: {
        adding: '追加中...',
        added: '追加しました！',
        quantity: '数量',
        soldOut: '売り切れ',
        error: 'エラー',
        shopNow: '今すぐ購入',
        shopCollection: 'コレクションを見る',
        collectionLabel: 'コレクション',
        addToCart: 'カートに追加',
        ratingLabel: '5段階中{rating}、レビュー{count}件',
        viewOriginal: '元の画像を見る',
        noPosts: 'Instagramの投稿はまだありません。',
        unableToLoad: 'Instagramフィードを読み込めませんでした。',
        view: '表示',
        shopTheLook: 'このルックを購入',
        more: '続きを読む',
        less: '閉じる',
        viewOnInstagram: 'Instagramで見る',
        close: '閉じる',
        previous: '前へ',
        next: '次へ',
        pause: '一時停止',
        play: '再生',
        follow: 'フォロー',
        followers: 'フォロワー',
        postsLabel: '投稿',
        followUs: 'Instagramでフォローしてください',
        mute: 'ミュート',
        unmute: 'ミュート解除',
        shop: '購入',
        videoLabel: '動画',
      },
      sv: {
        adding: 'Lägger till...',
        added: 'Tillagd!',
        quantity: 'Antal',
        soldOut: 'Slutsåld',
        error: 'Fel',
        shopNow: 'Handla nu',
        shopCollection: 'Handla kollektionen',
        collectionLabel: 'Kollektion',
        addToCart: 'Lägg i varukorgen',
        ratingLabel: 'Betyg {rating} av 5, {count} recensioner',
        viewOriginal: 'Visa original',
        noPosts: 'Inga Instagram-inlägg än.',
        unableToLoad: 'Det gick inte att läsa in Instagram-flödet.',
        view: 'Visa',
        shopTheLook: 'Shoppa looken',
        more: 'mer',
        less: 'mindre',
        viewOnInstagram: 'Visa på Instagram',
        close: 'Stäng',
        previous: 'Föregående',
        next: 'Nästa',
        pause: 'Pausa',
        play: 'Spela',
        follow: 'Följ',
        followers: 'Följare',
        postsLabel: 'Inlägg',
        followUs: 'Följ oss på Instagram',
        mute: 'Stäng av ljud',
        unmute: 'Slå på ljud',
        shop: 'Handla',
        videoLabel: 'Video',
      },
      da: {
        adding: 'Tilføjer...',
        added: 'Tilføjet!',
        quantity: 'Antal',
        soldOut: 'Udsolgt',
        error: 'Fejl',
        shopNow: 'Køb nu',
        shopCollection: 'Se kollektionen',
        collectionLabel: 'Kollektion',
        addToCart: 'Læg i kurv',
        ratingLabel: 'Vurderet {rating} ud af 5, {count} anmeldelser',
        viewOriginal: 'Se original',
        noPosts: 'Ingen Instagram-opslag endnu.',
        unableToLoad: 'Instagram-feedet kunne ikke indlæses.',
        view: 'Se',
        shopTheLook: 'Shop looket',
        more: 'mere',
        less: 'mindre',
        viewOnInstagram: 'Se på Instagram',
        close: 'Luk',
        previous: 'Forrige',
        next: 'Næste',
        pause: 'Pause',
        play: 'Afspil',
        follow: 'Følg',
        followers: 'Følgere',
        postsLabel: 'Opslag',
        followUs: 'Følg os på Instagram',
        mute: 'Slå lyd fra',
        unmute: 'Slå lyd til',
        shop: 'Køb',
        videoLabel: 'Video',
      },
      nl: {
        adding: 'Toevoegen...',
        added: 'Toegevoegd!',
        quantity: 'Aantal',
        soldOut: 'Uitverkocht',
        error: 'Fout',
        shopNow: 'Nu kopen',
        shopCollection: 'Bekijk collectie',
        collectionLabel: 'Collectie',
        addToCart: 'In winkelwagen',
        ratingLabel: 'Beoordeeld met {rating} van 5, {count} reviews',
        viewOriginal: 'Origineel bekijken',
        noPosts: 'Nog geen Instagram-berichten.',
        unableToLoad: 'Instagram-feed kan niet worden geladen.',
        view: 'Bekijken',
        shopTheLook: 'Shop de look',
        more: 'meer',
        less: 'minder',
        viewOnInstagram: 'Bekijken op Instagram',
        close: 'Sluiten',
        previous: 'Vorige',
        next: 'Volgende',
        pause: 'Pauzeren',
        play: 'Afspelen',
        follow: 'Volgen',
        followers: 'Volgers',
        postsLabel: 'Berichten',
        followUs: 'Volg ons op Instagram',
        mute: 'Geluid uit',
        unmute: 'Geluid aan',
        shop: 'Shoppen',
        videoLabel: 'Video',
      },
      nb: {
        adding: 'Legger til...',
        added: 'Lagt til!',
        quantity: 'Antall',
        soldOut: 'Utsolgt',
        error: 'Feil',
        shopNow: 'Kjøp nå',
        shopCollection: 'Se kolleksjonen',
        collectionLabel: 'Kolleksjon',
        addToCart: 'Legg i handlekurven',
        ratingLabel: 'Vurdert {rating} av 5, {count} anmeldelser',
        viewOriginal: 'Se original',
        noPosts: 'Ingen Instagram-innlegg ennå.',
        unableToLoad: 'Kunne ikke laste inn Instagram-feeden.',
        view: 'Se',
        shopTheLook: 'Shop looken',
        more: 'mer',
        less: 'mindre',
        viewOnInstagram: 'Se på Instagram',
        close: 'Lukk',
        previous: 'Forrige',
        next: 'Neste',
        pause: 'Pause',
        play: 'Spill av',
        follow: 'Følg',
        followers: 'Følgere',
        postsLabel: 'Innlegg',
        followUs: 'Følg oss på Instagram',
        mute: 'Slå av lyd',
        unmute: 'Slå på lyd',
        shop: 'Handle',
        videoLabel: 'Video',
      },
      'zh-CN': {
        adding: '正在添加...',
        added: '已添加！',
        quantity: '数量',
        soldOut: '已售罄',
        error: '错误',
        shopNow: '立即购买',
        shopCollection: '选购系列',
        collectionLabel: '系列',
        addToCart: '加入购物车',
        ratingLabel: '评分 {rating}/5，{count} 条评价',
        viewOriginal: '查看原图',
        noPosts: '暂无 Instagram 帖子。',
        unableToLoad: '无法加载 Instagram 信息流。',
        view: '查看',
        shopTheLook: '选购同款',
        more: '展开',
        less: '收起',
        viewOnInstagram: '在 Instagram 上查看',
        close: '关闭',
        previous: '上一个',
        next: '下一个',
        pause: '暂停',
        play: '播放',
        follow: '关注',
        followers: '粉丝',
        postsLabel: '帖子',
        followUs: '在 Instagram 上关注我们',
        mute: '静音',
        unmute: '取消静音',
        shop: '购买',
        videoLabel: '视频',
      },
      ko: {
        adding: '추가 중...',
        added: '추가되었습니다!',
        quantity: '수량',
        soldOut: '품절',
        error: '오류',
        shopNow: '지금 구매',
        shopCollection: '컬렉션 쇼핑',
        collectionLabel: '컬렉션',
        addToCart: '장바구니에 담기',
        ratingLabel: '5점 만점에 {rating}점, 리뷰 {count}개',
        viewOriginal: '원본 보기',
        noPosts: '아직 Instagram 게시물이 없습니다.',
        unableToLoad: 'Instagram 피드를 불러올 수 없습니다.',
        view: '보기',
        shopTheLook: '이 룩 쇼핑하기',
        more: '더 보기',
        less: '접기',
        viewOnInstagram: 'Instagram에서 보기',
        close: '닫기',
        previous: '이전',
        next: '다음',
        pause: '일시 중지',
        play: '재생',
        follow: '팔로우',
        followers: '팔로워',
        postsLabel: '게시물',
        followUs: 'Instagram에서 팔로우하세요',
        mute: '음소거',
        unmute: '음소거 해제',
        shop: '쇼핑',
        videoLabel: '동영상',
      },
      tr: {
        adding: 'Ekleniyor...',
        added: 'Eklendi!',
        quantity: 'Adet',
        soldOut: 'Tükendi',
        error: 'Hata',
        shopNow: 'Hemen satın al',
        shopCollection: 'Koleksiyonu incele',
        collectionLabel: 'Koleksiyon',
        addToCart: 'Sepete ekle',
        ratingLabel: '5 üzerinden {rating} puan, {count} yorum',
        viewOriginal: 'Orijinali görüntüle',
        noPosts: 'Henüz Instagram gönderisi yok.',
        unableToLoad: 'Instagram akışı yüklenemedi.',
        view: 'Görüntüle',
        shopTheLook: 'Görünümü satın al',
        more: 'daha fazla',
        less: 'daha az',
        viewOnInstagram: 'Instagram\'da görüntüle',
        close: 'Kapat',
        previous: 'Önceki',
        next: 'Sonraki',
        pause: 'Duraklat',
        play: 'Oynat',
        follow: 'Takip et',
        followers: 'Takipçi',
        postsLabel: 'Gönderi',
        followUs: 'Bizi Instagram\'da takip edin',
        mute: 'Sesi kapat',
        unmute: 'Sesi aç',
        shop: 'Alışveriş',
        videoLabel: 'Video',
      },
    };
    // The language the shopper is viewing the store in (the theme sets
    // Shopify.locale and <html lang>), matched to a supported one.
    // Mirrors normalizeLocale in app/i18n/locales.ts. '' when unsupported.
    function matchStorefrontLocale(code) {
      var value = String(code || '').trim().replace('_', '-').toLowerCase();
      if (!value) return '';
      for (var key in STOREFRONT_I18N) {
        if (key.toLowerCase() === value) return key;
      }
      var base = value.split('-')[0];
      if (base === 'pt') return value === 'pt' || value === 'pt-br' ? 'pt-BR' : 'pt-PT';
      if (base === 'zh') return 'zh-CN';
      if (base === 'no' || base === 'nn' || base === 'nb') return 'nb';
      return STOREFRONT_I18N[base] ? base : '';
    }
    function detectStorefrontLocale() {
      var fromShopify = window.Shopify && window.Shopify.locale;
      return matchStorefrontLocale(fromShopify) || matchStorefrontLocale(document.documentElement.lang);
    }
    // Messages shown before the feed loads (e.g. a load error) use the store language.
    var ti = STOREFRONT_I18N[detectStorefrontLocale()] || STOREFRONT_I18N.en;

    function aspectRatioCss(value) {
      return (value || '3:4').replace(':', ' / ');
    }

    // A tile spanning two rows is half as wide relative to its height.
    function tallAspectRatioCss(value) {
      var parts = (value || '3:4').split(':');
      var w = parseFloat(parts[0]) || 3;
      var h = parseFloat(parts[1]) || 4;
      return w + ' / ' + (h * 2);
    }

    function setupCoverflow(wrap, track) {
      var items = Array.prototype.slice.call(track.children);
      var count = items.length;
      if (!count) return;
      // Wrap around only when there are enough posts to fill both sides
      // without the same post appearing twice.
      var loop = count >= 5;
      // Start in the middle (3 posts -> the 2nd) so both sides are filled.
      var active = Math.min(Math.floor((count - 1) / 2), 2);

      function offsetOf(index) {
        var offset = index - active;
        if (loop) {
          if (offset > count / 2) offset -= count;
          if (offset < -count / 2) offset += count;
        }
        return offset;
      }

      function render() {
        items.forEach(function (item, index) {
          var offset = offsetOf(index);
          var distance = Math.abs(offset);
          var direction = offset < 0 ? -1 : 1;
          // Neighbours sit edge to edge with the centre post; anything past
          // the second neighbour is parked off-screen and hidden.
          var x = distance === 0 ? 0 : direction * (distance === 1 ? 96 : 180);
          var scale = distance === 0 ? 1 : distance === 1 ? 0.9 : 0.8;
          var rotate = distance === 0 ? 0 : -direction * 14;
          item.style.setProperty('--cf-x', 'calc(' + x + '% + ' + (direction * distance) + ' * var(--instafeed-gap))');
          item.style.setProperty('--cf-scale', scale);
          item.style.setProperty('--cf-rotate', rotate + 'deg');
          item.style.zIndex = String(10 - distance);
          item.classList.toggle('is-center', distance === 0);
          item.classList.toggle('is-side', distance === 1);
          // Only the centre and its two neighbours are visible; the rest wait
          // just off-screen so they slide in smoothly.
          item.classList.toggle('is-hidden', distance > 1);
          item.setAttribute('aria-hidden', distance > 1 ? 'true' : 'false');
        });
        if (prev && next && !loop) {
          prev.hidden = active === 0;
          next.hidden = active === count - 1;
        }
      }

      function go(index) {
        active = loop ? (index + count) % count : Math.max(0, Math.min(count - 1, index));
        render();
      }

      var prev = null;
      var next = null;
      // With 3 or fewer posts everything is already on screen (tap a side
      // post to centre it), so arrows only appear for longer feeds.
      if (count > 3) {
        prev = iconButton('instafeed-slide-btn instafeed-slide-prev', ICONS.prev, ti.previous);
        prev.onclick = function () { go(active - 1); };
        next = iconButton('instafeed-slide-btn instafeed-slide-next', ICONS.next, ti.next);
        next.onclick = function () { go(active + 1); };
        wrap.appendChild(prev);
        wrap.appendChild(next);
      }

      // Clicking a side post brings it to the centre instead of opening it.
      // Capture phase so the post's own popup/link handler never runs.
      track.addEventListener('click', function (event) {
        if (swiped) {
          swiped = false;
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        var item = event.target.closest('.instafeed-item');
        if (item && !item.classList.contains('is-center')) {
          event.preventDefault();
          event.stopPropagation();
          go(items.indexOf(item));
        }
      }, true);

      // Swipe on touch screens and drag with a mouse.
      var startX = null;
      var swiped = false;
      track.addEventListener('pointerdown', function (event) {
        startX = event.clientX;
        swiped = false;
      });
      track.addEventListener('pointerup', function (event) {
        if (startX === null) return;
        var dx = event.clientX - startX;
        startX = null;
        if (Math.abs(dx) > 40) {
          swiped = true;
          go(active + (dx < 0 ? 1 : -1));
        }
      });
      track.addEventListener('pointercancel', function () { startX = null; });

      wrap.addEventListener('keydown', function (event) {
        if (event.key === 'ArrowLeft') go(active - 1);
        if (event.key === 'ArrowRight') go(active + 1);
      });

      render();
    }

    var ICONS = {
      heart: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.5 1.1 4.3 2.4.8-1.3 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z"></path></svg>',
      comment: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M12 3C6.5 3 2 6.9 2 11.6c0 2.4 1.2 4.6 3.1 6.1L4.4 21l3.9-1.9c1.2.4 2.4.6 3.7.6 5.5 0 10-3.9 10-8.6S17.5 3 12 3z"></path></svg>',
      bag: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><path d="M3 6h18"></path><path d="M16 10a4 4 0 0 1-8 0"></path></svg>',
      close: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"></path></svg>',
      prev: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"></path></svg>',
      next: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"></path></svg>',
      pause: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"></rect><rect x="14" y="5" width="4" height="14" rx="1"></rect></svg>',
      play: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"></path></svg>',
      instagram: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"></rect><circle cx="12" cy="12" r="4"></circle><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"></circle></svg>',
      collection: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect></svg>',
    };

    // App logo (assets/app-logo.png, URL set by the snippet); the Instagram
    // glyph if it is missing.
    function logoMarkup() {
      var url = window.InstafeedLogo;
      return url
        ? '<img class="instafeed-logo-img" src="' + String(url).replace(/"/g, "&quot;") + '" alt="" aria-hidden="true">'
        : ICONS.instagram;
    }

    function el(tag, className, text) {
      var node = document.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      return node;
    }

    function iconButton(className, icon, label) {
      var btn = el('button', className);
      btn.type = 'button';
      btn.innerHTML = icon;
      btn.setAttribute('aria-label', label);
      return btn;
    }

    function formatMoney(amount, currencyCode) {
      var value = parseFloat(amount);
      if (isNaN(value)) return '';
      try {
        return new Intl.NumberFormat(document.documentElement.lang || undefined, {
          style: 'currency',
          currency: currencyCode || 'USD',
        }).format(value);
      } catch (e) {
        return (currencyCode ? currencyCode + ' ' : '') + value.toFixed(2);
      }
    }

    function flashButton(button, text, stateClass, originalText) {
      button.textContent = text;
      if (stateClass) button.classList.add(stateClass);
      setTimeout(function () {
        button.textContent = originalText;
        button.disabled = false;
        if (stateClass) button.classList.remove(stateClass);
      }, 1600);
    }

    function addToCart(variantId, button, quantity, onSuccess) {
      var originalText = button.textContent;
      button.textContent = ti.adding;
      button.disabled = true;
      var numericId = String(variantId).split('/').pop();
      fetch(routeRoot() + 'cart/add.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ items: [{ id: numericId, quantity: quantity || 1 }] }),
      })
        .then(function (res) {
          if (!res.ok) throw new Error('Add to cart failed');
          return res.json();
        })
        .then(function (data) {
          flashButton(button, ti.added, 'is-success', originalText);
          // Analytics: the value added, in the shop's currency (Markets
          // prices are converted back with the store's exchange rate).
          var rate = parseFloat(window.Shopify && window.Shopify.currency && window.Shopify.currency.rate) || 1;
          var items = (data && data.items) || [];
          for (var t = 0; t < items.length; t++) {
            trackEvent('add_to_cart', {
              p: postIdFor(button),
              pr: items[t].product_id,
              v: Math.round(((items[t].final_price || 0) * (quantity || 1)) / rate),
            });
          }
          if (onSuccess) onSuccess();
          // Let themes that listen for these refresh their cart drawer/count.
          document.dispatchEvent(new CustomEvent('cart:refresh', { bubbles: true }));
          document.dispatchEvent(new CustomEvent('instafeed:added-to-cart', { bubbles: true, detail: data }));
        })
        .catch(function () {
          flashButton(button, ti.error, 'is-error', originalText);
        });
    }

    function routeRoot() {
      var root = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/';
      return root.charAt(root.length - 1) === '/' ? root : root + '/';
    }

    function buildThumb(imageUrl, alt, href, fallbackIcon) {
      var link = el('a');
      link.href = href;
      link.tabIndex = -1;
      link.setAttribute('aria-hidden', 'true');
      if (imageUrl) {
        var img = el('img', 'instafeed-card-thumb');
        img.src = imageUrl;
        img.alt = alt;
        img.loading = 'lazy';
        link.appendChild(img);
      } else {
        var placeholder = el('span', 'instafeed-card-thumb');
        placeholder.innerHTML = fallbackIcon || ICONS.bag;
        link.appendChild(placeholder);
      }
      return link;
    }

    // Storefront product JSON (/products/<handle>.js): live prices, compare-at
    // prices and variants. One request per product per page view.
    var productJsonCache = {};
    function fetchProductJson(handle) {
      if (!productJsonCache[handle]) {
        productJsonCache[handle] = fetch(routeRoot() + 'products/' + encodeURIComponent(handle) + '.js', {
          headers: { Accept: 'application/json' },
        }).then(function (res) {
          if (!res.ok) throw new Error('Product not found');
          return res.json();
        });
        productJsonCache[handle].catch(function () {
          delete productJsonCache[handle];
        });
      }
      return productJsonCache[handle];
    }

    function variantNumericId(variantId) {
      return String(variantId || '').split('/').pop();
    }

    // Price text, plus the crossed-out compare-at price when on sale.
    function fillPrice(node, variant, currencyCode, withCompare) {
      node.textContent = formatMoney(variant.price / 100, currencyCode);
      if (withCompare && variant.compare_at_price && variant.compare_at_price > variant.price) {
        node.appendChild(document.createTextNode(' '));
        node.appendChild(el('s', 'instafeed-card-compare', formatMoney(variant.compare_at_price / 100, currencyCode)));
      }
    }

    // ★★★★½ 4.6 (128): grey stars with gold ones on top, cut to the rating.
    function buildRating(rating, count) {
      var row = el('p', 'instafeed-card-rating');
      row.setAttribute('role', 'img');
      row.setAttribute('aria-label', (ti.ratingLabel || '{rating} / 5 ({count})')
        .replace('{rating}', rating).replace('{count}', count));
      var stars = el('span', 'instafeed-stars', '\u2605\u2605\u2605\u2605\u2605');
      var fill = el('span', 'instafeed-stars-fill', '\u2605\u2605\u2605\u2605\u2605');
      fill.style.width = Math.max(0, Math.min(100, (rating / 5) * 100)) + '%';
      stars.appendChild(fill);
      stars.setAttribute('aria-hidden', 'true');
      row.appendChild(stars);
      var text = el('span', 'instafeed-rating-text', Number(rating).toFixed(1) + ' (' + count + ')');
      text.setAttribute('aria-hidden', 'true');
      row.appendChild(text);
      return row;
    }

    // ps: the product popup editor's settings for this device (popup only).
    function buildProductCard(product, ps) {
      var href = routeRoot() + 'products/' + encodeURIComponent(product.handle);
      var card = el('div', 'instafeed-card');
      card.appendChild(buildThumb(product.imageUrl, product.title, href));

      var info = el('div', 'instafeed-card-info');
      var title = el('a', 'instafeed-card-title', product.title);
      title.href = href;
      info.appendChild(title);

      // Settings > Reviews: stars from the shop's reviews app (sent only when on).
      if (product.rating && product.ratingCount) info.appendChild(buildRating(product.rating, product.ratingCount));

      var price = formatMoney(product.price, product.currencyCode);
      if (price && !(ps && ps.priceShow === false)) {
        var priceNode = el('p', 'instafeed-card-price', price);
        info.appendChild(priceNode);
        if (ps && ps.priceDisplay === 'compare') {
          fetchProductJson(product.handle)
            .then(function (json) {
              var id = Number(variantNumericId(product.variantId));
              var variant = (json.variants || []).filter(function (v) { return v.id === id; })[0] || (json.variants || [])[0];
              if (variant) fillPrice(priceNode, variant, product.currencyCode, true);
            })
            .catch(function () { /* keep the stored price */ });
        }
      }

      var actions = el('div', 'instafeed-card-actions');
      if (product.variantId && !(ps && ps.cartShow === false)) {
        var addBtn = el('button', 'instafeed-btn instafeed-btn-primary', (ps && ps.cartText) || ti.addToCart);
        addBtn.type = 'button';
        addBtn.onclick = function (event) {
          event.stopPropagation();
          if (ps && ps.cartPopup) openCartPopup(product, ps, card, addBtn);
          else addToCart(product.variantId, addBtn);
        };
        actions.appendChild(addBtn);
      }
      if (!(ps && ps.viewShow === false)) {
        var view = el('a', 'instafeed-btn', ti.view);
        view.href = href;
        actions.appendChild(view);
      }
      if (actions.children.length) info.appendChild(actions);

      card.appendChild(info);
      // Analytics: the product's image, title or View link was clicked.
      card.addEventListener('click', function (event) {
        var link = event.target && event.target.closest ? event.target.closest('a') : null;
        if (link) trackEvent('product_click', { p: postIdFor(card), pr: product.id });
      });
      return card;
    }

    // "Add to cart popup": pick options and quantity, shown over the post popup.
    function openCartPopup(product, ps, card, triggerBtn) {
      var modal = card.closest('.instafeed-modal');
      if (!modal) {
        addToCart(product.variantId, triggerBtn);
        return;
      }
      var originalText = triggerBtn.textContent;
      triggerBtn.disabled = true;
      fetchProductJson(product.handle)
        .then(function (json) {
          triggerBtn.disabled = false;
          var variants = json.variants || [];
          if (!variants.length) throw new Error('No variants');
          var currentId = Number(variantNumericId(product.variantId));
          var current = variants.filter(function (v) { return v.id === currentId && v.available; })[0] ||
            variants.filter(function (v) { return v.available; })[0] || variants[0];

          var panel = el('div', 'instafeed-cart-popup');
          panel.setAttribute('role', 'dialog');
          panel.setAttribute('aria-label', json.title || product.title);

          var media = el('div', 'instafeed-cart-popup-media');
          var img = el('img');
          img.alt = json.title || product.title;
          media.appendChild(img);
          panel.appendChild(media);

          var infoCol = el('div', 'instafeed-cart-popup-info');
          infoCol.appendChild(el('p', 'instafeed-cart-popup-title', json.title || product.title));
          var priceNode = el('p', 'instafeed-cart-popup-price');
          infoCol.appendChild(priceNode);

          // One select per option, unless it's the single "Default Title" variant.
          var options = json.options || [];
          var hasOptions = !(variants.length === 1 && options.length <= 1);
          var selects = [];
          if (hasOptions) {
            options.forEach(function (option, index) {
              var name = typeof option === 'string' ? option : option.name;
              var values = typeof option === 'string'
                ? variants.map(function (v) { return v.options[index]; }).filter(function (v, i, a) { return a.indexOf(v) === i; })
                : option.values;
              var label = el('label', 'instafeed-cart-popup-field');
              label.appendChild(el('span', null, name));
              var select = el('select');
              values.forEach(function (value) {
                var opt = el('option', null, value);
                opt.value = value;
                select.appendChild(opt);
              });
              select.value = current.options[index];
              select.onchange = update;
              selects.push(select);
              label.appendChild(select);
              infoCol.appendChild(label);
            });
          }

          var qtyLabel = el('label', 'instafeed-cart-popup-field');
          qtyLabel.appendChild(el('span', null, ti.quantity || 'Quantity'));
          var qty = el('input', 'instafeed-cart-popup-qty');
          qty.type = 'number';
          qty.min = '1';
          qty.value = '1';
          qtyLabel.appendChild(qty);
          infoCol.appendChild(qtyLabel);

          var submit = el('button', 'instafeed-cart-popup-btn', ps.cartPopupText || ti.addToCart);
          submit.type = 'button';
          infoCol.appendChild(submit);
          panel.appendChild(infoCol);

          var closeBtn = iconButton('instafeed-cart-popup-close', ICONS.close, ti.close);
          panel.appendChild(closeBtn);

          function selectedVariant() {
            if (!hasOptions) return variants[0];
            var chosen = selects.map(function (sel) { return sel.value; });
            return variants.filter(function (v) {
              return chosen.every(function (value, i) { return v.options[i] === value; });
            })[0] || null;
          }
          function update() {
            var variant = selectedVariant();
            var image = (variant && variant.featured_image && variant.featured_image.src) || json.featured_image || product.imageUrl;
            if (image) img.src = String(image).indexOf('//') === 0 ? 'https:' + image : image;
            media.classList.toggle('is-empty', !image);
            if (variant) fillPrice(priceNode, variant, product.currencyCode, ps.priceDisplay === 'compare');
            submit.disabled = !variant || !variant.available;
            submit.textContent = !variant || !variant.available ? (ti.soldOut || 'Sold out') : (ps.cartPopupText || ti.addToCart);
          }
          function closePanel() {
            document.removeEventListener('keydown', onKey, true);
            panel.remove();
            triggerBtn.focus({ preventScroll: true });
          }
          function onKey(event) {
            if (event.key === 'Escape') {
              event.stopPropagation();
              closePanel();
            }
          }
          closeBtn.onclick = closePanel;
          document.addEventListener('keydown', onKey, true);
          submit.onclick = function () {
            var variant = selectedVariant();
            if (!variant) return;
            addToCart(variant.id, submit, Math.max(1, parseInt(qty.value, 10) || 1), function () {
              setTimeout(closePanel, 900);
            });
          };

          update();
          modal.appendChild(panel);
          submit.focus({ preventScroll: true });
        })
        .catch(function () {
          triggerBtn.disabled = false;
          triggerBtn.textContent = originalText;
          addToCart(product.variantId, triggerBtn);
        });
    }

    function buildCollectionCard(collection) {
      var href = routeRoot() + 'collections/' + encodeURIComponent(collection.handle);
      var card = el('div', 'instafeed-card instafeed-card--collection');
      card.appendChild(buildThumb(collection.imageUrl, collection.title, href, ICONS.collection));

      var info = el('div', 'instafeed-card-info');
      info.appendChild(el('p', 'instafeed-card-eyebrow', ti.collectionLabel));
      var title = el('a', 'instafeed-card-title', collection.title);
      title.href = href;
      info.appendChild(title);

      var actions = el('div', 'instafeed-card-actions');
      var shopLink = el('a', 'instafeed-btn instafeed-btn-primary', ti.shopCollection);
      shopLink.href = href;
      actions.appendChild(shopLink);
      info.appendChild(actions);

      card.appendChild(info);
      return card;
    }

    function shoppableCount(post) {
      return (post.products ? post.products.length : 0) +
        (post.collections ? post.collections.length : 0);
    }

    function isShoppable(post) {
      return shoppableCount(post) > 0;
    }

    function buildShopList(post, ps) {
      var list = el('div', 'instafeed-shop-list' + (ps && ps.layout === 'grid' ? ' instafeed-shop-list--grid' : ''));
      list.setAttribute('data-ig-post', post.id);
      (post.products || []).forEach(function (product) {
        list.appendChild(buildProductCard(product, ps));
      });
      (post.collections || []).forEach(function (collection) {
        list.appendChild(buildCollectionCard(collection));
      });
      return list;
    }

    var openQuickPanel = null;

    function buildProductBadge(post, postIndex) {
      var wrap = el('div');
      var count = shoppableCount(post);

      var badge = el('button', 'instafeed-shop-badge');
      badge.type = 'button';
      badge.innerHTML = ICONS.bag;
      badge.appendChild(el('span', null, String(count)));
      badge.setAttribute('aria-label', ti.shopTheLook + ' (' + count + ')');
      badge.setAttribute('aria-expanded', 'false');

      var panel = el('div', 'instafeed-quick-panel');
      panel.hidden = true;
      var header = el('div', 'instafeed-quick-header');
      header.appendChild(el('span', null, ti.shopTheLook));
      var closeBtn = iconButton('instafeed-quick-close', ICONS.close, ti.close);
      header.appendChild(closeBtn);
      panel.appendChild(header);
      panel.appendChild(buildShopList(post));

      function setOpen(open) {
        if (open && openQuickPanel && openQuickPanel !== setOpen) openQuickPanel(false);
        panel.hidden = !open;
        badge.hidden = open;
        badge.setAttribute('aria-expanded', String(open));
        openQuickPanel = open ? setOpen : null;
      }

      badge.onclick = function (event) {
        event.stopPropagation();
        // Tiles that are too narrow for the quick panel (e.g. 2-column mobile
        // grids) open the full "Shop the look" popup instead.
        var tile = wrap.parentNode;
        if (tile && tile.offsetWidth < 240) {
          renderPopup(post, postIndex);
          return;
        }
        setOpen(true);
      };
      closeBtn.onclick = function (event) {
        event.stopPropagation();
        setOpen(false);
        badge.focus();
      };
      panel.onclick = function (event) {
        event.stopPropagation();
      };

      wrap.appendChild(badge);
      wrap.appendChild(panel);
      return wrap;
    }

    function createMediaEl(mediaType, url) {
      var node;
      if (mediaType === 'YOUTUBE') {
        node = document.createElement('iframe');
        node.src = url + (url.indexOf('?') === -1 ? '?' : '&') + 'autoplay=1';
        node.setAttribute('frameborder', '0');
        node.setAttribute(
          'allow',
          'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture'
        );
        node.setAttribute('allowfullscreen', '');
      } else if (mediaType === 'VIDEO') {
        node = document.createElement('video');
        node.src = url;
        node.controls = true;
        node.autoplay = true;
        node.playsInline = true;
      } else {
        node = document.createElement('img');
        node.src = url;
        node.alt = '';
      }
      return node;
    }

    function currentPopupSettings() {
      if (!popupSettings) return null;
      var mobile = window.matchMedia('(max-width: 749px)').matches;
      return (mobile && popupSettings.mobile) || popupSettings.desktop || null;
    }

    // Popup editor styles as CSS variables (read by .instafeed-popup--custom rules).
    function applyPopupStyles(node, ps) {
      node.classList.add('instafeed-popup--custom');
      var px = function (n) { return (typeof n === 'number' ? n : 0) + 'px'; };
      var vars = {
        '--ifp-title-size': px(ps.titleSize),
        '--ifp-title-weight': ps.titleWeight,
        '--ifp-title-color': ps.titleColor,
        '--ifp-card-bg': ps.cardBg,
        '--ifp-card-border': ps.cardBorder,
        '--ifp-card-radius': px(ps.cardRadius),
        '--ifp-name-size': px(ps.nameSize),
        '--ifp-name-weight': ps.nameWeight,
        '--ifp-name-color': ps.nameColor,
        '--ifp-price-size': px(ps.priceSize),
        '--ifp-price-weight': ps.priceWeight,
        '--ifp-price-color': ps.priceColor,
        '--ifp-cart-size': px(ps.cartSize),
        '--ifp-cart-weight': ps.cartWeight,
        '--ifp-cart-radius': px(ps.cartRadius),
        '--ifp-cart-color': ps.cartColor,
        '--ifp-cart-bg': ps.cartBg,
        '--ifp-cart-hover': ps.cartHover,
        '--ifp-popup-size': px(ps.popupSize),
        '--ifp-popup-weight': ps.popupWeight,
        '--ifp-popup-radius': px(ps.popupRadius),
        '--ifp-popup-color': ps.popupColor,
        '--ifp-popup-bg': ps.popupBg,
        '--ifp-popup-hover': ps.popupHover,
      };
      Object.keys(vars).forEach(function (key) {
        if (vars[key] !== undefined && vars[key] !== null && vars[key] !== '') node.style.setProperty(key, String(vars[key]));
      });
    }

    // fromArrows: opened with the popup's previous/next arrows (not a new click).
    function renderPopup(post, postIndex, fromArrows) {
      if (!fromArrows) trackEvent('click', { p: post.id });
      var previousOverflow = document.body.style.overflow;
      var previousFocus = document.activeElement;
      document.body.style.overflow = 'hidden';

      var overlay = el('div', 'instafeed-popup-overlay');
      overlay.setAttribute('data-ig-post', post.id);
      var ps = currentPopupSettings();
      if (ps) applyPopupStyles(overlay, ps);
      var modal = el('div', 'instafeed-modal');
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', ti.shopTheLook);

      function close(restoreFocus) {
        document.removeEventListener('keydown', onKeydown);
        document.body.style.overflow = previousOverflow;
        overlay.remove();
        if (restoreFocus && previousFocus && previousFocus.focus) previousFocus.focus();
      }

      var canNavigatePosts = typeof postIndex === 'number' && allPosts.length > 1;
      function goToPost(newIndex) {
        close(false);
        renderPopup(allPosts[newIndex], newIndex, true);
      }
      function prevPost() {
        goToPost((postIndex - 1 + allPosts.length) % allPosts.length);
      }
      function nextPost() {
        goToPost((postIndex + 1) % allPosts.length);
      }

      function onKeydown(event) {
        if (event.key === 'Escape') close(true);
        else if (canNavigatePosts && event.key === 'ArrowLeft') prevPost();
        else if (canNavigatePosts && event.key === 'ArrowRight') nextPost();
      }
      document.addEventListener('keydown', onKeydown);

      if (canNavigatePosts) {
        var prevPostBtn = iconButton('instafeed-popup-post-nav instafeed-popup-post-nav-prev', ICONS.prev, ti.previous);
        prevPostBtn.onclick = prevPost;
        overlay.appendChild(prevPostBtn);
        var nextPostBtn = iconButton('instafeed-popup-post-nav instafeed-popup-post-nav-next', ICONS.next, ti.next);
        nextPostBtn.onclick = nextPost;
        overlay.appendChild(nextPostBtn);
      }

      // Media column (with carousel support)
      var mediaCol = el('div', 'instafeed-modal-media');
      var slides = post.carouselChildren && post.carouselChildren.length
        ? post.carouselChildren
        : [{ media_type: post.mediaType, media_url: post.mediaUrl, thumbnail_url: post.thumbnailUrl }];
      var slideIndex = 0;
      // Blurred copy of the photo behind it, so space around a photo that
      // doesn't match the popup's shape is filled instead of black bars.
      var backdrop = el('div', 'instafeed-modal-backdrop');
      mediaCol.appendChild(backdrop);
      var stage = el('div', 'instafeed-modal-stage');
      mediaCol.appendChild(stage);
      var dots = [];

      function showSlide(index) {
        slideIndex = index;
        stage.innerHTML = '';
        var slide = slides[index];
        stage.appendChild(createMediaEl(slide.media_type, slide.media_url));
        var backdropUrl = slide.media_type === 'IMAGE' || slide.media_type === 'CAROUSEL_ALBUM'
          ? slide.media_url
          : slide.media_type === 'VIDEO' ? (slide.thumbnail_url || (index === 0 ? post.thumbnailUrl : '')) : '';
        backdrop.style.backgroundImage = backdropUrl ? 'url("' + String(backdropUrl).replace(/"/g, '%22') + '")' : '';
        mediaCol.classList.toggle('has-backdrop', Boolean(backdropUrl));
        dots.forEach(function (dot, i) {
          dot.classList.toggle('is-active', i === index);
        });
      }

      if (slides.length > 1) {
        var prevSlide = iconButton('instafeed-slide-btn instafeed-slide-prev', ICONS.prev, ti.previous);
        prevSlide.onclick = function () {
          showSlide((slideIndex - 1 + slides.length) % slides.length);
        };
        var nextSlide = iconButton('instafeed-slide-btn instafeed-slide-next', ICONS.next, ti.next);
        nextSlide.onclick = function () {
          showSlide((slideIndex + 1) % slides.length);
        };
        var dotsWrap = el('div', 'instafeed-dots');
        slides.forEach(function () {
          var dot = el('span', 'instafeed-dot');
          dots.push(dot);
          dotsWrap.appendChild(dot);
        });
        mediaCol.appendChild(prevSlide);
        mediaCol.appendChild(nextSlide);
        mediaCol.appendChild(dotsWrap);
      }
      showSlide(0);

      // Side column: header, caption, shop the look
      var side = el('div', 'instafeed-modal-side');
      var header = el('div', 'instafeed-modal-header');
      var isInstagramPost = String(post.id || '').indexOf('custom-') !== 0;
      if (isInstagramPost) {
        var avatar = el('span', 'instafeed-ig-avatar');
        avatar.innerHTML = logoMarkup();
        header.appendChild(avatar);
        header.appendChild(el('span', 'instafeed-modal-header-title', 'Instagram'));
      } else {
        header.appendChild(el('span', 'instafeed-modal-header-title', ''));
      }
      if (post.permalink) {
        var original = el('a', null, isInstagramPost ? ti.viewOnInstagram : ti.viewOriginal);
        original.href = post.permalink;
        original.target = '_blank';
        original.rel = 'noopener noreferrer';
        header.appendChild(original);
      }
      side.appendChild(header);

      var body = el('div', 'instafeed-modal-body');
      if (isShoppable(post)) {
        if (!(ps && ps.titleShow === false)) {
          var heading = el('div', 'instafeed-shop-heading');
          heading.appendChild(el('span', null, (ps && ps.titleText) || ti.shopTheLook));
          if (!(ps && ps.titleCount === false)) {
            heading.appendChild(el('span', 'instafeed-count', String(shoppableCount(post))));
          }
          body.appendChild(heading);
        }
        body.appendChild(buildShopList(post, ps));
      }
      if (post.caption) {
        var captionWrap = el('div');
        if (isShoppable(post)) captionWrap.style.marginTop = '20px';
        var caption = el('p', 'instafeed-modal-caption', post.caption);
        captionWrap.appendChild(caption);
        if (post.caption.length > 220) {
          caption.classList.add('is-clamped');
          var toggle = el('button', 'instafeed-link-btn', ti.more);
          toggle.type = 'button';
          toggle.onclick = function () {
            var clamped = caption.classList.toggle('is-clamped');
            toggle.textContent = clamped ? ti.more : ti.less;
          };
          captionWrap.appendChild(toggle);
        }
        body.appendChild(captionWrap);
      }
      side.appendChild(body);

      var closeBtn = iconButton('instafeed-modal-close', ICONS.close, ti.close);
      closeBtn.onclick = function () {
        close(true);
      };

      modal.appendChild(mediaCol);
      modal.appendChild(side);
      modal.appendChild(closeBtn);
      overlay.appendChild(modal);
      overlay.addEventListener('click', function (event) {
        if (event.target === overlay) close(true);
      });

      document.body.appendChild(overlay);
      closeBtn.focus({ preventScroll: true });
    }

    // ---------- Profile header / card ----------
    function formatCount(value) {
      if (value === null || value === undefined) return '';
      try {
        return new Intl.NumberFormat(document.documentElement.lang || undefined, {
          notation: value >= 10000 ? 'compact' : 'standard',
        }).format(value);
      } catch (e) {
        return String(value);
      }
    }

    function buildAvatar(profile) {
      if (profile && profile.profilePictureUrl) {
        var img = el('img', 'instafeed-profile-avatar');
        img.src = profile.profilePictureUrl;
        img.alt = profile.username || '';
        img.loading = 'lazy';
        return img;
      }
      var empty = el('span', 'instafeed-profile-avatar instafeed-profile-avatar--empty');
      empty.innerHTML = logoMarkup();
      return empty;
    }

    function profileLink(profile, className, text) {
      var link = el('a', className, text);
      link.href = profile.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      return link;
    }

    // Row above the posts: photo, @username + Follow, followers + posts.
    function buildProfileHeader(profile, feed) {
      if (!profile || !profile.username) return null;
      feed = feed || {};
      var on = function (key) { return feed[key] !== false; };
      // Fixed grid cells so hiding one part doesn't shuffle the others.
      var place = function (node, column, row) {
        node.style.gridColumn = column;
        node.style.gridRow = row;
        return node;
      };
      var row = el('div', 'instafeed-profile');
      if (on('profileAvatar')) row.appendChild(buildAvatar(profile));
      var body = el('div', 'instafeed-profile-body');
      if (on('profileName')) {
        body.appendChild(place(profileLink(profile, 'instafeed-profile-name', profile.username), 1, 1));
      }
      if (on('profileFollow')) {
        body.appendChild(place(profileLink(profile, 'instafeed-profile-follow', ti.follow), 2, 1));
      }
      if (on('profileFollowers') && profile.followersCount !== null && profile.followersCount !== undefined) {
        body.appendChild(place(el('span', 'instafeed-profile-stat', formatCount(profile.followersCount) + ' ' + ti.followers), 1, 2));
      }
      if (on('profilePosts') && profile.mediaCount !== null && profile.mediaCount !== undefined) {
        body.appendChild(place(el('span', 'instafeed-profile-stat', formatCount(profile.mediaCount) + ' ' + ti.postsLabel), 2, 2));
      }
      if (body.children.length) row.appendChild(body);
      return row.children.length ? row : null;
    }

    // Split profile on phones: profile row (avatar, name, Follow, stats) + title.
    // Scattered collage uses it without the title (withTitle = false).
    function buildProfileRowCard(profile, feed, withTitle) {
      var card = el('div', 'instafeed-profile-card instafeed-profile-card--row');
      var row = buildProfileHeader(profile, feed);
      if (row) card.appendChild(row);
      if (withTitle !== false) {
        card.appendChild(el('p', 'instafeed-profile-card-title', (feed.showTitle !== false && feed.title) || ti.followUs));
      }
      return card;
    }

    // Card used by the Split profile and Scattered collage layouts.
    function buildProfileCard(profile, feed, withTitle) {
      var card = el('div', 'instafeed-profile-card');
      card.appendChild(buildAvatar(profile));
      if (profile && profile.username) card.appendChild(el('strong', null, profile.username));
      if (withTitle !== false) {
        card.appendChild(el('p', 'instafeed-profile-card-title', (feed.showTitle !== false && feed.title) || ti.followUs));
      }
      if (profile && profile.followersCount !== null && profile.followersCount !== undefined) {
        card.appendChild(el('span', 'instafeed-profile-stat', formatCount(profile.followersCount) + ' ' + ti.followers));
      }
      if (profile && profile.mediaCount !== null && profile.mediaCount !== undefined) {
        card.appendChild(el('span', 'instafeed-profile-stat', formatCount(profile.mediaCount) + ' ' + ti.postsLabel));
      }
      if (profile && profile.url) card.appendChild(profileLink(profile, 'instafeed-follow-btn', ti.follow));
      return card;
    }

    // Prev/next arrows for a horizontally scrolling track.
    function addScrollArrows(wrap, track) {
      var prevBtn = iconButton('instafeed-slide-btn instafeed-slide-prev', ICONS.prev, ti.previous);
      var nextBtn = iconButton('instafeed-slide-btn instafeed-slide-next', ICONS.next, ti.next);
      function sync() {
        prevBtn.hidden = track.scrollLeft <= 2;
        nextBtn.hidden = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
      }
      prevBtn.addEventListener('click', function () {
        track.scrollBy({ left: -track.clientWidth, behavior: 'smooth' });
      });
      nextBtn.addEventListener('click', function () {
        track.scrollBy({ left: track.clientWidth, behavior: 'smooth' });
      });
      track.addEventListener('scroll', sync, { passive: true });
      window.addEventListener('resize', sync);
      wrap.appendChild(prevBtn);
      wrap.appendChild(nextBtn);
      sync();
      // Images can change the scroll width once they load.
      setTimeout(sync, 400);
    }

    // Page dots for a horizontally scrolling track (one dot per screenful).
    function addScrollDots(parent, track) {
      var dots = el('div', 'instafeed-page-dots');
      parent.appendChild(dots);
      function pages() {
        return Math.max(1, Math.round(track.scrollWidth / Math.max(1, track.clientWidth)));
      }
      function build() {
        var count = Math.min(pages(), 10);
        dots.innerHTML = '';
        dots.hidden = count < 2;
        for (var i = 0; i < count; i++) {
          (function (page) {
            var dot = el('button');
            dot.type = 'button';
            dot.setAttribute('aria-label', String(page + 1));
            dot.addEventListener('click', function () {
              track.scrollTo({ left: page * track.clientWidth, behavior: 'smooth' });
            });
            dots.appendChild(dot);
          })(i);
        }
        sync();
      }
      function sync() {
        var max = Math.max(1, track.scrollWidth - track.clientWidth);
        var count = dots.children.length;
        var current = Math.round((track.scrollLeft / max) * (count - 1));
        Array.prototype.forEach.call(dots.children, function (dot, index) {
          dot.setAttribute('aria-current', index === current ? 'true' : 'false');
        });
      }
      track.addEventListener('scroll', sync, { passive: true });
      window.addEventListener('resize', build);
      build();
      setTimeout(build, 400);
    }

    // Material carousel: a hero post and the next two, moved by arrows/swipe.
    function setupCarousel(wrap, track, feed, isMobile) {
      var items = Array.prototype.slice.call(track.children);
      var count = items.length;
      if (!count) return;
      var hero = 0;
      var parts = String(feed.aspectRatio || '3:4').split(':');
      var w = Number(parts[0]) || 3;
      var h = Number(parts[1]) || 4;
      // Big post + the next two at 2 : 1 : 1 (phones and desktop alike).
      // Track height = the big post's height at the feed's ratio.
      var heroShare = 2 / (2 + Math.min(2, count - 1));
      track.style.aspectRatio = String((w / h) / heroShare);

      function render() {
        items.forEach(function (item, index) {
          item.classList.toggle('is-hero', index === hero);
          item.classList.toggle('is-next', index > hero && index <= hero + 2);
          item.setAttribute('aria-hidden', index >= hero && index <= hero + 2 ? 'false' : 'true');
        });
        if (prevBtn) {
          prevBtn.hidden = hero === 0;
          nextBtn.hidden = hero >= count - 1;
        }
      }
      function go(index) {
        hero = Math.max(0, Math.min(count - 1, index));
        render();
      }

      var prevBtn = null;
      var nextBtn = null;
      if (count > 1) {
        prevBtn = iconButton('instafeed-slide-btn instafeed-slide-prev', ICONS.prev, ti.previous);
        nextBtn = iconButton('instafeed-slide-btn instafeed-slide-next', ICONS.next, ti.next);
        prevBtn.onclick = function () { go(hero - 1); };
        nextBtn.onclick = function () { go(hero + 1); };
        wrap.appendChild(prevBtn);
        wrap.appendChild(nextBtn);
      }

      // Clicking a narrow post makes it the hero instead of opening it.
      var swiped = false;
      track.addEventListener('click', function (event) {
        var item = event.target.closest('.instafeed-item');
        if (swiped || (item && !item.classList.contains('is-hero'))) {
          event.preventDefault();
          event.stopPropagation();
          if (!swiped && item) go(items.indexOf(item));
          swiped = false;
        }
      }, true);
      var startX = null;
      track.addEventListener('pointerdown', function (event) { startX = event.clientX; swiped = false; });
      track.addEventListener('pointerup', function (event) {
        if (startX === null) return;
        var dx = event.clientX - startX;
        startX = null;
        if (Math.abs(dx) > 40) {
          swiped = true;
          go(hero + (dx < 0 ? 1 : -1));
        }
      });
      render();
    }

    var FONT_WEIGHTS = { normal: 400, medium: 500, semibold: 600, bold: 700 };

    // Profile row, title and subtitle above the posts, styled from the feed editor.
    function buildHeading(feed, profile) {
      var box = el('div', 'instafeed-heading');
      box.style.textAlign = feed.titleAlign || 'center';
      if (feed.showProfile) {
        var row = buildProfileHeader(profile, feed);
        if (row) box.appendChild(row);
      }
      // "Show title" is on by default; with no text entered the feed shows
      // the translated default heading.
      if (feed.showTitle !== false) {
        var title = el('h3', 'instafeed-title', feed.title || ti.followUs);
        if (feed.titleSize) title.style.fontSize = feed.titleSize + 'px';
        if (feed.titleWeight) title.style.fontWeight = FONT_WEIGHTS[feed.titleWeight] || 700;
        if (feed.titleColor) title.style.color = feed.titleColor;
        if (feed.subtitleAlign) title.style.textAlign = feed.titleAlign || 'center';
        box.appendChild(title);
      }
      if (feed.showSubtitle && feed.subtitle) {
        var subtitle = el('p', 'instafeed-subtitle', feed.subtitle);
        if (feed.subtitleSize) subtitle.style.fontSize = feed.subtitleSize + 'px';
        if (feed.subtitleWeight) subtitle.style.fontWeight = feed.subtitleWeight;
        if (feed.subtitleAlign) subtitle.style.textAlign = feed.subtitleAlign;
        if (feed.subtitleColor) {
          subtitle.style.color = feed.subtitleColor;
          subtitle.style.opacity = '1';
        }
        box.appendChild(subtitle);
      }
      return box.children.length ? box : null;
    }

    function buildCounts(post) {
      var hasLikes = typeof post.likeCount === 'number';
      var hasComments = typeof post.commentsCount === 'number';
      if (!hasLikes && !hasComments) return null;
      var counts = el('span', 'instafeed-counts');
      if (hasLikes) {
        var likes = el('span');
        likes.innerHTML = ICONS.heart;
        likes.appendChild(document.createTextNode(formatCount(post.likeCount)));
        counts.appendChild(likes);
      }
      if (hasComments) {
        var comments = el('span');
        comments.innerHTML = ICONS.comment;
        comments.appendChild(document.createTextNode(formatCount(post.commentsCount)));
        counts.appendChild(comments);
      }
      return counts;
    }

    // "Video autoplay: when posts appear" plays muted videos while on screen.
    function autoplayWhenVisible(video) {
      video.muted = true;
      video.setAttribute('muted', '');
      var play = function () {
        var promise = video.play();
        if (promise && promise.catch) promise.catch(function () {});
      };
      if (!('IntersectionObserver' in window)) {
        play();
        return;
      }
      new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) play();
          else video.pause();
        });
      }, { threshold: 0.25 }).observe(video);
    }

    // The merchant's custom CSS, nested under this feed's root so it only
    // styles this feed.
    function applyCustomCss(css) {
      var styleId = root.id + '-custom-css';
      var existing = document.getElementById(styleId);
      if (!css || !String(css).trim()) {
        if (existing) existing.parentNode.removeChild(existing);
        return;
      }
      var style = existing || document.createElement('style');
      style.id = styleId;
      var selector = '#' + (window.CSS && CSS.escape ? CSS.escape(root.id) : root.id);
      style.textContent = selector + ' {\n' + css + '\n}';
      if (!existing) document.head.appendChild(style);
    }

    // Full-screen story viewer: progress bars, tap left/right, auto-advance
    // (5 s per photo, a video plays to its end), Esc or X to close.
    function openStoryViewer(stories, startIndex, profile) {
      var index = startIndex;
      var timer = null;
      var overlay = el('div', 'instafeed-story-viewer');
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      var frame = el('div', 'instafeed-story-frame');
      var bars = el('div', 'instafeed-story-bars');
      var fills = stories.map(function () {
        var track = el('span');
        var fill = el('i');
        track.appendChild(fill);
        bars.appendChild(track);
        return fill;
      });
      var head = el('div', 'instafeed-story-head');
      if (profile && profile.username) {
        head.appendChild(buildAvatar(profile));
        head.appendChild(el('span', null, profile.username));
      }
      var when = el('small');
      head.appendChild(when);
      var close = iconButton('instafeed-story-close', ICONS.close, ti.close);
      head.appendChild(close);
      var prevTap = el('button', 'instafeed-story-tap instafeed-story-tap--prev');
      prevTap.type = 'button';
      prevTap.setAttribute('aria-label', ti.previous);
      var nextTap = el('button', 'instafeed-story-tap instafeed-story-tap--next');
      nextTap.type = 'button';
      nextTap.setAttribute('aria-label', ti.next);
      var link = el('a', 'instafeed-story-link', ti.viewOnInstagram);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      var media = null;
      frame.appendChild(bars);
      frame.appendChild(head);
      frame.appendChild(prevTap);
      frame.appendChild(nextTap);
      frame.appendChild(link);
      overlay.appendChild(frame);

      function ago(timestamp) {
        var hours = Math.max(0, Math.round((Date.now() - new Date(timestamp).getTime()) / 3600000));
        return hours < 1 ? '' : hours + 'h';
      }
      function finish() {
        clearTimeout(timer);
        document.removeEventListener('keydown', onKey);
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        document.body.style.overflow = '';
      }
      function show(i) {
        if (i < 0) i = 0;
        if (i >= stories.length) return finish();
        index = i;
        clearTimeout(timer);
        var story = stories[index];
        fills.forEach(function (fill, n) {
          fill.style.transition = 'none';
          fill.style.width = n < index ? '100%' : '0';
        });
        if (media) frame.removeChild(media);
        var isVideo = story.mediaType === 'VIDEO';
        media = el(isVideo ? 'video' : 'img');
        media.src = story.mediaUrl;
        if (isVideo) {
          media.autoplay = true;
          media.playsInline = true;
          media.muted = true;
          media.onended = function () { show(index + 1); };
        } else {
          media.alt = '';
        }
        frame.insertBefore(media, bars);
        when.textContent = ago(story.timestamp);
        link.hidden = !story.permalink;
        if (story.permalink) link.href = story.permalink;
        var duration = 5000;
        var start = function (ms) {
          requestAnimationFrame(function () {
            fills[index].style.transition = 'width ' + ms + 'ms linear';
            fills[index].style.width = '100%';
          });
          timer = setTimeout(function () { show(index + 1); }, ms);
        };
        if (isVideo) {
          media.onloadedmetadata = function () {
            var ms = isFinite(media.duration) && media.duration > 0 ? media.duration * 1000 : 15000;
            clearTimeout(timer);
            start(ms);
          };
        } else {
          start(duration);
        }
      }
      function onKey(event) {
        if (event.key === 'Escape') finish();
        if (event.key === 'ArrowRight') show(index + 1);
        if (event.key === 'ArrowLeft') show(index - 1);
      }
      prevTap.onclick = function () { show(index - 1); };
      nextTap.onclick = function () { show(index + 1); };
      close.onclick = finish;
      overlay.addEventListener('click', function (event) {
        if (event.target === overlay) finish();
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(overlay);
      document.body.style.overflow = 'hidden';
      show(index);
    }

    // "none", "visible" or "hover" (the original behaviour, and the default).
    // ---------- Shoppable video feed (layout "reels") ----------
    // A row of tall video cards. A card opens a full-screen player that swipes
    // up and down through the feed, with the post's products beside the video
    // (desktop) or in a bottom sheet (phones).
    var REEL_ICONS = {
      sound: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor"></path><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"></path></svg>',
      muted: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor"></path><path d="m16 9 5 6M21 9l-5 6"></path></svg>',
      up: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"></path></svg>',
      down: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>',
    };

    function isVideoPost(post) {
      return post.mediaType === 'VIDEO' || post.mediaType === 'YOUTUBE';
    }

    // Still image for a YouTube embed URL (custom media has no thumbnail).
    function youtubeThumb(url) {
      var match = /(?:embed\/|v=|youtu\.be\/|shorts\/)([\w-]{6,})/.exec(url || '');
      return match ? 'https://i.ytimg.com/vi/' + match[1] + '/hqdefault.jpg' : '';
    }

    function reelStill(post) {
      if (post.mediaType === 'YOUTUBE') return post.thumbnailUrl || youtubeThumb(post.mediaUrl);
      if (post.mediaType === 'VIDEO') return post.thumbnailUrl || '';
      return post.thumbnailUrl || post.mediaUrl;
    }

    function buildReelCard(post, index, list, feed) {
      var card = el('button', 'instafeed-reel-card');
      card.type = 'button';
      card.setAttribute('aria-label', post.caption ? post.caption.slice(0, 90) : ti.videoLabel);
      var media;
      if (post.mediaType === 'VIDEO') {
        media = document.createElement('video');
        media.src = post.mediaUrl;
        media.muted = true;
        media.loop = true;
        media.playsInline = true;
        media.preload = 'metadata';
        if (post.thumbnailUrl) media.poster = post.thumbnailUrl;
        // Reels play silently while on screen ("No autoplay" keeps them still).
        if (videoMode(feed) !== 'none') autoplayWhenVisible(media);
      } else {
        media = document.createElement('img');
        media.src = reelStill(post);
        media.alt = '';
        media.loading = 'lazy';
      }
      media.className = 'instafeed-reel-media';
      media.setAttribute('aria-hidden', 'true');
      card.appendChild(media);
      if (isVideoPost(post)) {
        var badge = el('span', 'instafeed-reel-badge');
        badge.innerHTML = ICONS.play;
        card.appendChild(badge);
      }
      var info = el('span', 'instafeed-reel-info');
      if (feed.showCaption && post.caption) info.appendChild(el('span', 'instafeed-reel-caption', post.caption));
      var product = (post.products || [])[0];
      if (product) {
        var chip = el('span', 'instafeed-reel-product');
        if (product.imageUrl) {
          var thumb = el('img');
          thumb.src = product.imageUrl;
          thumb.alt = '';
          thumb.loading = 'lazy';
          chip.appendChild(thumb);
        }
        var text = el('span', 'instafeed-reel-product-text');
        text.appendChild(el('span', 'instafeed-reel-product-title', product.title));
        var price = formatMoney(product.price, product.currencyCode);
        if (price) text.appendChild(el('span', 'instafeed-reel-product-price', price));
        chip.appendChild(text);
        var extra = shoppableCount(post) - 1;
        if (extra > 0) chip.appendChild(el('span', 'instafeed-reel-more', '+' + extra));
        info.appendChild(chip);
      }
      if (info.children.length) card.appendChild(info);
      card.addEventListener('click', function () {
        openReelsViewer(list, index);
      });
      return card;
    }

    // Sound stays on/off across slides and players on the page.
    var reelsMuted = false;

    // One full-screen slide: the video and the post's products.
    function buildReelSlide(post, ps, onAutoMute) {
      var node = el('div', 'instafeed-reel-slide');
      var stage = el('div', 'instafeed-reel-stage');
      node.appendChild(stage);

      var still = reelStill(post);
      var video = null;
      var youtubeHolder = null;
      if (post.mediaType === 'VIDEO') {
        video = document.createElement('video');
        video.className = 'instafeed-reel-media';
        video.src = post.mediaUrl;
        video.loop = true;
        video.playsInline = true;
        video.preload = 'none';
        if (still) video.poster = still;
        // Tap the video to pause / play.
        video.addEventListener('click', function () {
          if (video.paused) playVideo();
          else video.pause();
        });
        stage.appendChild(video);
      } else if (post.mediaType === 'YOUTUBE') {
        youtubeHolder = el('div', 'instafeed-reel-media instafeed-reel-youtube');
        if (still) youtubeHolder.style.backgroundImage = 'url("' + still.replace(/"/g, '%22') + '")';
        stage.appendChild(youtubeHolder);
      } else {
        var img = el('img', 'instafeed-reel-media');
        img.src = post.mediaUrl || still;
        img.alt = post.caption || '';
        img.loading = 'lazy';
        stage.appendChild(img);
      }

      var overlay = el('div', 'instafeed-reel-overlay');
      if (post.caption) overlay.appendChild(el('p', 'instafeed-reel-overlay-caption', post.caption));
      var count = shoppableCount(post);
      var sheet = null;
      if (count > 0) {
        // Phones: "Shop (n)" opens the products in a bottom sheet.
        var shopBtn = el('button', 'instafeed-reel-shop-btn');
        shopBtn.type = 'button';
        shopBtn.innerHTML = ICONS.bag;
        shopBtn.appendChild(el('span', null, ti.shop + ' (' + count + ')'));
        overlay.appendChild(shopBtn);
        sheet = el('div', 'instafeed-reel-sheet');
        sheet.hidden = true;
        var sheetHead = el('div', 'instafeed-reel-sheet-head');
        sheetHead.appendChild(el('span', null, ti.shopTheLook));
        var sheetClose = iconButton('instafeed-reel-sheet-close', ICONS.close, ti.close);
        sheetHead.appendChild(sheetClose);
        sheet.appendChild(sheetHead);
        sheet.appendChild(buildShopList(post, ps));
        node.appendChild(sheet);
        shopBtn.addEventListener('click', function () {
          sheet.hidden = false;
          sheetClose.focus({ preventScroll: true });
        });
        sheetClose.addEventListener('click', function () {
          sheet.hidden = true;
          shopBtn.focus({ preventScroll: true });
        });
      }
      stage.appendChild(overlay);

      // Desktop: products beside the video.
      var side = el('div', 'instafeed-reel-side');
      if (count > 0) {
        side.appendChild(el('h3', 'instafeed-reel-side-title', ti.shopTheLook));
        side.appendChild(buildShopList(post, ps));
      } else if (post.caption) {
        side.appendChild(el('p', 'instafeed-reel-side-caption', post.caption));
      }
      if (post.permalink) {
        var igLink = el('a', 'instafeed-reel-ig');
        igLink.href = post.permalink;
        igLink.target = '_blank';
        igLink.rel = 'noopener noreferrer';
        igLink.innerHTML = ICONS.instagram;
        igLink.appendChild(el('span', null, ti.viewOnInstagram));
        side.appendChild(igLink);
      }
      if (side.children.length) node.appendChild(side);
      else node.classList.add('instafeed-reel-slide--solo');

      function playVideo() {
        if (!video) return;
        video.muted = reelsMuted;
        var attempt = video.play();
        if (attempt && attempt.catch) {
          attempt.catch(function () {
            // The browser blocked sound: play muted instead.
            if (video.muted) return;
            video.muted = true;
            reelsMuted = true;
            onAutoMute();
            var retry = video.play();
            if (retry && retry.catch) retry.catch(function () {});
          });
        }
      }

      return {
        node: node,
        hasSound: post.mediaType === 'VIDEO' || post.mediaType === 'YOUTUBE',
        preload: function () {
          if (video && video.preload === 'none') video.preload = 'auto';
        },
        activate: function () {
          if (video) {
            video.preload = 'auto';
            playVideo();
          }
          if (youtubeHolder && !youtubeHolder.firstChild) {
            var frame = createMediaEl('YOUTUBE', post.mediaUrl + (post.mediaUrl.indexOf('?') === -1 ? '?' : '&') + 'playsinline=1' + (reelsMuted ? '&mute=1' : ''));
            youtubeHolder.appendChild(frame);
          }
        },
        deactivate: function () {
          if (video) video.pause();
          // Remove the YouTube player so it stops (and frees memory).
          if (youtubeHolder) youtubeHolder.innerHTML = '';
          if (sheet) sheet.hidden = true;
        },
        setMuted: function (muted) {
          if (video) {
            video.muted = muted;
            if (!muted && video.paused) playVideo();
          }
        },
      };
    }

    function openReelsViewer(list, startIndex) {
      trackEvent('click', { p: list[startIndex].id });
      var previousOverflow = document.body.style.overflow;
      var previousFocus = document.activeElement;
      document.body.style.overflow = 'hidden';
      var ps = currentPopupSettings();

      var viewer = el('div', 'instafeed-reels-viewer');
      viewer.setAttribute('role', 'dialog');
      viewer.setAttribute('aria-modal', 'true');
      viewer.setAttribute('aria-label', ti.shopTheLook);
      if (ps) applyPopupStyles(viewer, ps);
      var scroller = el('div', 'instafeed-reels-scroller');
      viewer.appendChild(scroller);

      var closeBtn = iconButton('instafeed-reels-close', ICONS.close, ti.close);
      var soundBtn = iconButton('instafeed-reels-sound', '', ti.mute);
      var upBtn = iconButton('instafeed-reels-nav instafeed-reels-up', REEL_ICONS.up, ti.previous);
      var downBtn = iconButton('instafeed-reels-nav instafeed-reels-down', REEL_ICONS.down, ti.next);
      function syncSound() {
        soundBtn.innerHTML = reelsMuted ? REEL_ICONS.muted : REEL_ICONS.sound;
        soundBtn.setAttribute('aria-label', reelsMuted ? ti.unmute : ti.mute);
        soundBtn.setAttribute('aria-pressed', reelsMuted ? 'true' : 'false');
      }
      syncSound();
      viewer.appendChild(closeBtn);
      viewer.appendChild(soundBtn);
      if (list.length > 1) {
        viewer.appendChild(upBtn);
        viewer.appendChild(downBtn);
      }

      var slides = [];
      for (var i = 0; i < list.length; i++) {
        var slide = buildReelSlide(list[i], ps, syncSound);
        slides.push(slide);
        scroller.appendChild(slide.node);
      }

      var current = -1;
      function activate(index) {
        if (index === current || index < 0 || index >= slides.length) return;
        if (current >= 0) slides[current].deactivate();
        current = index;
        slides[index].activate();
        if (slides[index + 1]) slides[index + 1].preload();
        soundBtn.hidden = !slides[index].hasSound;
        upBtn.disabled = index === 0;
        downBtn.disabled = index === slides.length - 1;
      }
      function goTo(index, smooth) {
        var target = Math.max(0, Math.min(slides.length - 1, index));
        scroller.scrollTo({ top: slides[target].node.offsetTop, behavior: smooth ? 'smooth' : 'auto' });
      }
      // The slide filling the screen is the one that plays.
      function syncFromScroll() {
        activate(Math.round(scroller.scrollTop / Math.max(1, scroller.clientHeight)));
      }
      var scrollTimer = null;
      function onScroll() {
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(syncFromScroll, 120);
      }
      scroller.addEventListener('scroll', onScroll, { passive: true });

      function close() {
        clearTimeout(scrollTimer);
        document.removeEventListener('keydown', onKeydown);
        for (var j = 0; j < slides.length; j++) slides[j].deactivate();
        viewer.remove();
        document.body.style.overflow = previousOverflow;
        if (previousFocus && previousFocus.focus) previousFocus.focus({ preventScroll: true });
      }
      function onKeydown(event) {
        if (event.key === 'Escape') {
          close();
          return;
        }
        var tag = event.target && event.target.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
        if (event.key === 'ArrowDown' || event.key === 'PageDown') {
          event.preventDefault();
          goTo(current + 1, true);
        } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
          event.preventDefault();
          goTo(current - 1, true);
        }
      }
      document.addEventListener('keydown', onKeydown);
      closeBtn.addEventListener('click', close);
      upBtn.addEventListener('click', function () { goTo(current - 1, true); });
      downBtn.addEventListener('click', function () { goTo(current + 1, true); });
      soundBtn.addEventListener('click', function () {
        reelsMuted = !reelsMuted;
        syncSound();
        if (slides[current]) slides[current].setMuted(reelsMuted);
      });
      // Clicking the dark space around a slide closes the player.
      scroller.addEventListener('click', function (event) {
        if (event.target && event.target.classList && event.target.classList.contains('instafeed-reel-slide')) close();
      });

      document.body.appendChild(viewer);
      goTo(startIndex, false);
      activate(startIndex);
      closeBtn.focus({ preventScroll: true });
    }

    function renderReels(posts, feed, cols) {
      // Videos lead; photos follow so the row is never empty.
      var list = posts.filter(isVideoPost).concat(posts.filter(function (post) { return !isVideoPost(post); }));
      var wrap = el('div', 'instafeed-track-wrap instafeed-reels-wrap');
      var track = el('div', 'instafeed-reels');
      track.style.setProperty('--instafeed-reels-cols', Math.max(1, Math.min(cols, list.length)));
      list.forEach(function (post, index) {
        track.appendChild(buildReelCard(post, index, list, feed));
      });
      wrap.appendChild(track);
      root.appendChild(wrap);
      if (list.length > cols) {
        addScrollArrows(wrap, track);
        addScrollDots(root, track);
      }
    }

    function videoMode(feed) {
      if (feed.videoPlay === 'none' || feed.videoPlay === 'visible') return feed.videoPlay;
      return 'hover';
    }

    var CAPTION_LAYOUTS = ['grid', 'slider', 'marquee', 'masonry', 'stories', 'stacked', 'shop_grid', 'shop_slider'];

    function buildPostElement(post, feed, postIndex) {
      var wrapper = document.createElement('div');
      wrapper.className = 'instafeed-item';
      if (post.mediaType === 'VIDEO' || post.mediaType === 'YOUTUBE') {
        wrapper.classList.add('instafeed-item--video');
      }

      var media;
      var isVideo = post.mediaType === 'VIDEO';
      var isYouTube = post.mediaType === 'YOUTUBE';
      if (isVideo) {
        media = document.createElement('video');
        media.src = post.mediaUrl;
        media.muted = true;
        media.loop = true;
        media.playsInline = true;
        media.preload = 'auto';
        if (videoMode(feed) === 'visible') autoplayWhenVisible(media);
      } else {
        media = document.createElement('img');
        media.src = post.thumbnailUrl || post.mediaUrl;
        media.loading = 'lazy';
        media.alt = post.caption || '';
      }

      if (feed.onPostClick === 'redirect') {
        var link = document.createElement('a');
        link.href = post.permalink;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.addEventListener('click', function () {
          trackEvent('click', { p: post.id });
        });
        link.appendChild(media);
        wrapper.appendChild(link);
      } else if (feed.onPostClick === 'none') {
        wrapper.classList.add('instafeed-item--static');
        wrapper.appendChild(media);
      } else {
        media.addEventListener('click', function () {
          renderPopup(post, postIndex);
        });
        wrapper.appendChild(media);

        if (isVideo || isYouTube) {
          var playBtn = document.createElement('button');
          playBtn.className = 'instafeed-play-btn';
          playBtn.setAttribute('aria-label', 'Play video');
          playBtn.innerHTML =
            '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
          playBtn.onclick = function (event) {
            event.stopPropagation();
            renderPopup(post, postIndex);
          };
          wrapper.appendChild(playBtn);
          // The play icon only shows while the video is not playing
          // (autoplay on scroll or hover hides it, pausing brings it back).
          if (isVideo) {
            var syncPlaying = function () {
              wrapper.classList.toggle('instafeed-is-playing', !media.paused && !media.ended);
            };
            media.addEventListener('playing', syncPlaying);
            media.addEventListener('pause', syncPlaying);
            media.addEventListener('ended', syncPlaying);
            media.addEventListener('emptied', syncPlaying);
          }
        }

        if (isVideo && videoMode(feed) === 'hover') {
          wrapper.addEventListener('mouseenter', function () {
            media.currentTime = 0;
            var playPromise = media.play();
            if (playPromise && playPromise.catch) {
              playPromise.catch(function () {});
            }
          });
          wrapper.addEventListener('mouseleave', function () {
            media.pause();
          });
        }
      }

      if (feed.layout === 'list' && post.caption) {
        var caption = document.createElement('p');
        caption.className = 'instafeed-list-caption';
        caption.textContent = post.caption;
        wrapper.appendChild(caption);
      }

      if (feed.showCounts) {
        var counts = buildCounts(post);
        if (counts) wrapper.appendChild(counts);
      }

      if (post.caption && feed.showCaption && CAPTION_LAYOUTS.indexOf(feed.layout) !== -1) {
        wrapper.classList.add('instafeed-item--captioned');
        wrapper.appendChild(el('p', 'instafeed-caption', post.caption));
      } else if (post.caption && feed.overlayContent && feed.layout !== 'list') {
        wrapper.appendChild(el('p', 'instafeed-hover-caption', post.caption));
      }

      if (isShoppable(post)) {
        wrapper.appendChild(buildProductBadge(post, postIndex));
      }

      return wrapper;
    }

    // Channels > SEO rich snippets: schema.org data describing the posts, so
    // search engines and AI assistants understand the gallery. Once per page.
    function addSeoSnippets(list, profile, feedSettings) {
      if (document.querySelector('script[data-instagallery-seo]')) return;
      var images = [];
      list.slice(0, 20).forEach(function (post) {
        var src = post.thumbnailUrl || (post.mediaType === 'VIDEO' ? '' : post.mediaUrl);
        if (!src) return;
        var image = { '@type': 'ImageObject', contentUrl: src, thumbnailUrl: src };
        if (post.caption) image.caption = String(post.caption).slice(0, 300);
        if (post.permalink) image.url = post.permalink;
        if (profile && profile.username) image.creator = { '@type': 'Person', name: profile.username, url: profile.url };
        images.push(image);
      });
      if (!images.length) return;
      var gallery = {
        '@context': 'https://schema.org',
        '@type': 'ImageGallery',
        name: (feedSettings && feedSettings.title) || (profile && profile.username ? '@' + profile.username + ' on Instagram' : 'Instagram'),
        url: window.location.href.split('#')[0],
        image: images,
      };
      var tag = document.createElement('script');
      tag.type = 'application/ld+json';
      tag.setAttribute('data-instagallery-seo', '1');
      tag.textContent = JSON.stringify(gallery).replace(/</g, '\\u003c');
      document.head.appendChild(tag);
    }

    // Blocks without a Feed ID (including every block added before multiple
    // feeds existed) get the shop's default feed.
    var feedId = (root.getAttribute('data-feed-id') || '').trim();
    var postsUrl = '/apps/instafeed/posts' + (feedId ? '?feed=' + encodeURIComponent(feedId) : '');
    // Added with Channels > Embed code (hidden when that's turned off in Settings).
    if (root.hasAttribute('data-instagallery-embed')) postsUrl += (feedId ? '&' : '?') + 'embed=1';
    // Product page block: the posts tagged with this product.
    var productId = (root.getAttribute('data-product-id') || '').trim();
    if (productId) postsUrl = '/apps/instafeed/product-posts?product=' + encodeURIComponent(productId);

    fetch(postsUrl)
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (data.paused) {
          root.innerHTML = '';
          root.style.display = 'none';
          return;
        }
        var posts = data.posts || [];
        var feed = data.feed || {};
        if (data.seo) addSeoSnippets(posts, data.profile, feed);
        // Phones get the feed's mobile settings (layout, ratio, radius, heading...).
        if (window.matchMedia('(max-width: 749px)').matches) {
          if (feed.mobile) feed = Object.assign({}, feed, feed.mobile);
          // Phones' own "Sort posts" order, when it differs from desktop.
          if (Array.isArray(data.mobilePosts)) posts = data.mobilePosts;
        }
        if (forcedLayout) feed.layout = forcedLayout;
        // Theme editor overrides from the block settings (title only; empty
        // values keep the app's settings).
        var themeTitle = (root.getAttribute('data-title') || '').trim();
        if (themeTitle) {
          feed.title = themeTitle;
          feed.showTitle = true;
        }
        var themeTitleColor = root.getAttribute('data-title-color');
        if (themeTitleColor) feed.titleColor = themeTitleColor;
        var themeTitleSize = parseInt(root.getAttribute('data-title-size') || '', 10);
        if (themeTitleSize > 0) feed.titleSize = themeTitleSize;
        var themeTitleAlign = root.getAttribute('data-title-align');
        if (themeTitleAlign === 'left' || themeTitleAlign === 'center' || themeTitleAlign === 'right') {
          feed.titleAlign = themeTitleAlign;
        }
        // Plan check for layouts the theme forces (e.g. the floating embed):
        // not included in the plan -> the floating bubble hides, others show a Grid.
        if (Array.isArray(data.allowedLayouts) && data.allowedLayouts.indexOf(feed.layout) === -1) {
          if (feed.layout === 'floating') {
            root.innerHTML = '';
            root.style.display = 'none';
            return;
          }
          feed.layout = 'grid';
        }
        if (feed.postsLimit > 0) posts = posts.slice(0, feed.postsLimit);
        var isFloating = feed.layout === 'floating';
        // Floating feeds render only the bubble: no bordered box or title.
        root.classList.toggle('instafeed-is-floating', isFloating);
        allPosts = posts;
        popupSettings = data.popup || null;
        trackFeedId = data.feedId || (productId ? 'product_page' : '');
        // Settings > Language: "Auto" follows the store language the shopper is viewing.
        var feedLocale = (data.autoLocale && detectStorefrontLocale()) || data.locale;
        ti = STOREFRONT_I18N[feedLocale] || STOREFRONT_I18N.en;

        root.innerHTML = '';
        // Feed editor spacing; older feeds fall back to the named presets.
        var gapPx = typeof feed.postGap === 'number' ? feed.postGap : (spacingMap[feed.postSpacing] ?? 8);
        root.style.setProperty('--instafeed-gap', gapPx + 'px');
        root.style.setProperty('--instafeed-pt', (typeof feed.paddingTop === 'number' ? feed.paddingTop : 28) + 'px');
        root.style.setProperty('--instafeed-pb', (typeof feed.paddingBottom === 'number' ? feed.paddingBottom : 28) + 'px');
        root.style.setProperty('--instafeed-heading-gap', (typeof feed.headingGap === 'number' ? feed.headingGap : 12) + 'px');
        // Transparent unless the merchant picked a colour or the bordered card.
        var background = isFloating ? 'frame' : (feed.background || 'transparent');
        root.classList.toggle('instafeed-bg-transparent', background === 'transparent');
        root.classList.toggle('instafeed-bg-color', background === 'color');
        root.classList.toggle('instafeed-bg-frame', background === 'frame');
        if (background === 'color') root.style.setProperty('--instafeed-bg', feed.bgColor || '#ffffff');
        applyCustomCss(feed.customCss);
        root.classList.toggle('instafeed-layout-stories', feed.layout === 'stories');
        // Hover overlay: Instagram logo and/or caption (Advanced > Media overlay).
        root.classList.toggle('instafeed-overlay-nologo', feed.overlayLogo === false);
        root.classList.toggle('instafeed-overlay-off', feed.overlayLogo === false && !feed.overlayContent);
        root.style.setProperty('--instafeed-size', (sizeMap[feed.postSize] || 140) + 'px');
        root.style.setProperty('--instafeed-fit', feed.postFit === 'contain' ? 'contain' : 'cover');
        root.style.setProperty('--instafeed-cols-desktop', feed.colsDesktop || 4);
        root.style.setProperty('--instafeed-cols-mobile', feed.colsMobile || 2);

        var isCircle = feed.postShape === 'circle';
        root.classList.toggle('instafeed-shape-circle', isCircle);
        root.style.setProperty('--instafeed-aspect-ratio', isCircle ? '1 / 1' : aspectRatioCss(feed.aspectRatio));
        root.style.setProperty('--instafeed-aspect-tall', tallAspectRatioCss(isCircle ? '1:1' : feed.aspectRatio));
        root.style.setProperty('--instafeed-radius', isCircle ? '9999px' : (feed.cornerRadius || 0) + 'px');

        if (posts.length === 0) {
          if (isFloating || productId) {
            root.style.display = 'none';
            return;
          }
          root.innerHTML = '<p>' + ti.noPosts + '</p>';
          return;
        }
        trackViewOnce(root);

        // Split profile and Scattered collage show the profile inside the
        // layout itself, so they skip the header row and title.
        var hasProfileCard = feed.layout === 'split' || feed.layout === 'scattered';
        if (!isFloating && !hasProfileCard) {
          var headingBox = buildHeading(feed, data.profile);
          if (headingBox) root.appendChild(headingBox);
        }

        if (feed.layout === 'floating') {
          var floating = document.createElement('button');
          floating.type = 'button';
          floating.className = 'instafeed-floating' +
            (root.getAttribute('data-position') === 'left' ? ' instafeed-floating-left' : '');
          floating.setAttribute('aria-label', ti.shopTheLook);
          var thumb = document.createElement('img');
          thumb.src = posts[0].thumbnailUrl || posts[0].mediaUrl;
          thumb.alt = '';
          floating.appendChild(thumb);
          var igBadge = document.createElement('span');
          igBadge.className = 'instafeed-floating-badge';
          igBadge.innerHTML = logoMarkup();
          floating.appendChild(igBadge);
          floating.addEventListener('click', function () {
            renderPopup(posts[0], 0);
          });
          root.appendChild(floating);
          return;
        }

        if (feed.layout === 'reels') {
          var reelsMobile = window.matchMedia('(max-width: 749px)').matches;
          renderReels(posts, feed, Math.max(1, (reelsMobile ? feed.colsMobile : feed.colsDesktop) || (reelsMobile ? 2 : 4)));
          return;
        }

        var layoutClassMap = {
          slider: 'instafeed-slider',
          marquee: 'instafeed-marquee-track',
          list: 'instafeed-list',
          grid: 'instafeed-grid',
          masonry: 'instafeed-masonry',
          highlight: 'instafeed-highlight',
          collage: 'instafeed-collage',
          coverflow: 'instafeed-coverflow-track',
          stories: 'instafeed-grid instafeed-stories-grid',
          carousel: 'instafeed-carousel',
          stacked: 'instafeed-stacked',
          split: 'instafeed-split-track',
          scattered: 'instafeed-scattered',
          shop_grid: 'instafeed-shop-grid',
          shop_slider: 'instafeed-hscroll instafeed-shop-slider',
        };
        var layout = layoutClassMap[feed.layout] ? feed.layout : 'grid';
        var container = document.createElement('div');
        container.className = layoutClassMap[layout];

        // Phones use the feed's mobile columns/rows, like the builder preview.
        var isMobile = window.matchMedia('(max-width: 749px)').matches;
        var rows = (isMobile ? feed.rowsMobile : feed.rowsDesktop) || 2;
        var cols = (isMobile ? feed.colsMobile : feed.colsDesktop) || (isMobile ? 2 : 4);
        var maxPostsByLayout = {
          grid: rows * cols,
          masonry: rows * cols,
          // The featured post takes four cells.
          // Phones: the featured post plus a cols x rows grid. Desktop: every
          // post, scrolling sideways (capped by the feed's "Number of posts").
          highlight: isMobile ? 1 + rows * cols : posts.length,
          // Each 2-row band holds 1.5 posts per column (two of every four are tall).
          // Collage pages through every post (9 per page).
          collage: posts.length,
          stories: rows * cols,
          shop_grid: rows * cols,
          // Two posts per side column plus two around the profile card.
          // Desktop: 3 columns around the card (6 posts). Phones: a row above
          // and a row below the profile bar.
          scattered: isMobile ? 2 * Math.max(1, cols) : 6,
        };
        var maxPosts = maxPostsByLayout[layout] || posts.length;

        // Shoppable layouts lead with the posts that have tagged products.
        var ordered = posts;
        if (layout === 'shop_grid' || layout === 'shop_slider') {
          ordered = posts.filter(isShoppable).concat(posts.filter(function (post) { return !isShoppable(post); }));
        }

        if (layout === 'scattered') {
          var scItems = ordered.slice(0, maxPosts).map(function (post) {
            return buildPostElement(post, feed, allPosts.indexOf(post));
          });
          if (isMobile) {
            // Row of posts, the profile bar, then a second row.
            container.classList.add('instafeed-scattered--mobile');
            container.style.setProperty('--sc-cols', Math.max(1, cols));
            var topRow = el('div', 'instafeed-scattered-row');
            var bottomRow = el('div', 'instafeed-scattered-row');
            scItems.forEach(function (item, i) { (i < cols ? topRow : bottomRow).appendChild(item); });
            container.appendChild(topRow);
            container.appendChild(buildProfileRowCard(data.profile, feed, false));
            if (bottomRow.children.length) container.appendChild(bottomRow);
          } else {
            // Three equal columns; the profile card sits under the middle post.
            // Order: left, middle, right, then left, right, and under the card.
            var columns = [
              el('div', 'instafeed-scattered-col'),
              el('div', 'instafeed-scattered-col'),
              el('div', 'instafeed-scattered-col'),
            ];
            var slots = [0, 1, 2, 0, 2, 1];
            var card = buildProfileCard(data.profile, feed, false);
            scItems.forEach(function (item, i) {
              if (slots[i] === 1 && columns[1].children.length === 1) columns[1].appendChild(card);
              columns[slots[i]].appendChild(item);
            });
            if (!card.parentNode) columns[1].appendChild(card);
            columns.forEach(function (column) { container.appendChild(column); });
          }
        } else {
          ordered.slice(0, maxPosts).forEach(function (post, index) {
            var postIndex = allPosts.indexOf(post);
            var item = buildPostElement(post, feed, postIndex);
            if (layout === 'shop_grid' || layout === 'shop_slider') {
              var shopItem = el('div', 'instafeed-shop-item');
              shopItem.appendChild(item);
              var product = (post.products || [])[0];
              var collection = (post.collections || [])[0];
              if (product) shopItem.appendChild(buildProductCard(product));
              else if (collection) shopItem.appendChild(buildCollectionCard(collection));
              var extra = shoppableCount(post) - 1;
              if (extra > 0) {
                var more = el('button', 'instafeed-shop-more', '+' + extra + ' ' + ti.more);
                more.type = 'button';
                more.style.background = 'none';
                more.style.border = 'none';
                more.style.cursor = 'pointer';
                more.onclick = function () { renderPopup(post, postIndex); };
                shopItem.appendChild(more);
              }
              item = shopItem;
            }
            container.appendChild(item);
          });
        }

        // Stories bar: the account's active Instagram stories (last 24 hours).
        // Hidden when there are none.
        var stories = data.stories || [];
        if (layout === 'stories' && stories.length) {
          var bar = el('div', 'instafeed-stories-bar');
          var storyCols = Math.max(3, (isMobile ? feed.storiesColsMobile : feed.storiesColsDesktop) || (isMobile ? 5 : 6));
          bar.style.setProperty('--instafeed-story-cols', storyCols);
          stories.forEach(function (storyData, index) {
            var story = el('button', 'instafeed-story');
            story.type = 'button';
            story.setAttribute('aria-label', ti.view);
            if (storyData.mediaType === 'VIDEO' && !storyData.thumbnailUrl) {
              var storyVideo = el('video');
              storyVideo.src = storyData.mediaUrl;
              storyVideo.muted = true;
              storyVideo.preload = 'metadata';
              story.appendChild(storyVideo);
            } else {
              var storyImg = el('img');
              storyImg.src = storyData.thumbnailUrl || storyData.mediaUrl;
              storyImg.alt = '';
              storyImg.loading = 'lazy';
              story.appendChild(storyImg);
            }
            story.onclick = function () { openStoryViewer(stories, index, data.profile); };
            bar.appendChild(story);
          });
          root.appendChild(bar);
        }

        if (layout === 'slider') {
          // Each post is exactly one column wide ("Columns" setting), even
          // when there are fewer posts than columns.
          var shownCount = Math.min(maxPosts, posts.length);
          container.style.setProperty('--instafeed-slider-cols', Math.max(1, cols));
          var sliderWrap = document.createElement('div');
          sliderWrap.className = 'instafeed-slider-wrap';
          sliderWrap.appendChild(container);
          root.appendChild(sliderWrap);
          if (shownCount > cols) {
            var prevBtn = iconButton('instafeed-slide-btn instafeed-slide-prev', ICONS.prev, ti.previous);
            var nextBtn = iconButton('instafeed-slide-btn instafeed-slide-next', ICONS.next, ti.next);
            var step = function (dir) {
              container.scrollBy({ left: dir * container.clientWidth, behavior: 'smooth' });
            };
            var syncArrows = function () {
              prevBtn.hidden = container.scrollLeft <= 2;
              nextBtn.hidden = container.scrollLeft + container.clientWidth >= container.scrollWidth - 2;
            };
            prevBtn.addEventListener('click', function () { step(-1); });
            nextBtn.addEventListener('click', function () { step(1); });
            container.addEventListener('scroll', syncArrows, { passive: true });
            window.addEventListener('resize', syncArrows);
            // "Arrows & dots" setting (product page block); feeds show both.
            var nav = feed.sliderNav || 'both';
            if (nav === 'both' || nav === 'arrows') {
              sliderWrap.appendChild(prevBtn);
              sliderWrap.appendChild(nextBtn);
            }
            if (feed.autoSlide) {
              // Advance a page every few seconds; pause while hovered/touched.
              var paused = false;
              sliderWrap.addEventListener('mouseenter', function () { paused = true; });
              sliderWrap.addEventListener('mouseleave', function () { paused = false; });
              sliderWrap.addEventListener('touchstart', function () { paused = true; }, { passive: true });
              sliderWrap.addEventListener('touchend', function () {
                setTimeout(function () { paused = false; }, 4000);
              }, { passive: true });
              setInterval(function () {
                if (paused || document.hidden || !container.isConnected) return;
                var atEnd = container.scrollLeft + container.clientWidth >= container.scrollWidth - 2;
                if (atEnd) container.scrollTo({ left: 0, behavior: 'smooth' });
                else step(1);
              }, Math.max(2, feed.autoSlideSeconds || 4) * 1000);
            }
            // Page dots under the slider.
            var pageCount = Math.min(Math.ceil(shownCount / Math.max(1, cols)), 10);
            var dots = el('div', 'instafeed-page-dots');
            for (var d = 0; d < pageCount; d++) {
              (function (page) {
                var dot = el('button');
                dot.type = 'button';
                dot.setAttribute('aria-label', String(page + 1));
                dot.addEventListener('click', function () {
                  container.scrollTo({ left: page * container.clientWidth, behavior: 'smooth' });
                });
                dots.appendChild(dot);
              })(d);
            }
            if (nav === 'both' || nav === 'dots') root.appendChild(dots);
            var syncDots = function () {
              var max = Math.max(1, container.scrollWidth - container.clientWidth);
              var current = Math.round((container.scrollLeft / max) * (pageCount - 1));
              Array.prototype.forEach.call(dots.children, function (dot, index) {
                dot.setAttribute('aria-current', index === current ? 'true' : 'false');
              });
            };
            container.addEventListener('scroll', syncDots, { passive: true });
            syncDots();
            syncArrows();
          }
        } else if (layout === 'coverflow') {
          var wrap = document.createElement('div');
          wrap.className = 'instafeed-coverflow';
          wrap.appendChild(container);
          root.appendChild(wrap);
          setupCoverflow(wrap, container);
        } else if (layout === 'carousel') {
          var carouselWrap = el('div', 'instafeed-track-wrap');
          carouselWrap.appendChild(container);
          root.appendChild(carouselWrap);
          setupCarousel(carouselWrap, container, feed, isMobile);
        } else if (layout === 'split') {
          var split = el('div', 'instafeed-split');
          split.appendChild(isMobile ? buildProfileRowCard(data.profile, feed) : buildProfileCard(data.profile, feed));
          var splitWrap = el('div', 'instafeed-track-wrap');
          // Columns beside the card: desktop = Columns - 1 (the card takes one),
          // phones = Columns. A second row only when one row is full.
          var splitCount = Math.min(maxPosts, posts.length);
          var splitBase = isMobile ? Math.max(1, feed.colsMobile || 2) : Math.max(2, (feed.colsDesktop || 4) - 1);
          var splitRows = splitCount > splitBase ? 2 : 1;
          var splitCols = Math.max(1, Math.min(splitBase, Math.ceil(splitCount / splitRows)));
          container.style.setProperty('--instafeed-split-rows', splitRows);
          container.style.setProperty('--instafeed-split-cols', splitCols);
          splitWrap.appendChild(container);
          split.appendChild(splitWrap);
          root.appendChild(split);
          if (splitCount > splitCols * splitRows) {
            addScrollArrows(splitWrap, container);
            addScrollDots(splitWrap, container);
          }
        } else if (layout === 'marquee') {
          // Auto scroll: the posts glide sideways on their own and loop.
          // The track holds two copies of the posts and moves by exactly one
          // copy, so the second takes over seamlessly where the first began.
          var mqWrap = el('div', 'instafeed-marquee');
          if (feed.marqueeDirection === 'right') mqWrap.classList.add('is-reverse');
          mqWrap.appendChild(container);
          root.appendChild(mqWrap);
          var mqCols = Math.max(1, cols);
          var mqPosts = ordered.slice(0, maxPosts);
          // One copy must at least fill the row.
          var mqLoop = [];
          while (mqPosts.length && mqLoop.length < Math.max(mqCols, mqPosts.length)) {
            mqLoop = mqLoop.concat(mqPosts);
          }
          container.innerHTML = '';
          [0, 1].forEach(function () {
            mqLoop.forEach(function (post) {
              container.appendChild(buildPostElement(post, feed, allPosts.indexOf(post)));
            });
          });
          var mqSeconds = { slow: 6, normal: 4, fast: 2.5 }[feed.marqueeSpeed] || 4;
          container.style.setProperty('--instafeed-mq-duration', (mqLoop.length * mqSeconds) + 's');
          // `cols` posts in view: the CSS sizes each post from the row's own
          // width (a container), so the theme's layout can't stretch them.
          mqWrap.style.setProperty('--instafeed-mq-cols', mqCols);
          // The row has no width of its own (it moves), so themes whose
          // blocks size to their content would shrink it to the title.
          // Make this feed, and Shopify's app block around it, fill the
          // width the section gives it.
          [root, root.closest('.shopify-app-block')].forEach(function (node) {
            if (!node || !node.parentElement) return;
            node.style.width = '100%';
            node.style.maxWidth = '100%';
            node.style.minWidth = '0';
            var parentStyle = getComputedStyle(node.parentElement);
            if (parentStyle.display.indexOf('flex') !== -1 && parentStyle.flexDirection.indexOf('column') === 0) {
              node.style.alignSelf = 'stretch';
            }
          });
          // Stand still while off screen (saves battery).
          if ('IntersectionObserver' in window) {
            new IntersectionObserver(function (entries) {
              mqWrap.classList.toggle('is-offscreen', !entries[0].isIntersecting);
            }).observe(mqWrap);
          }
          if (feed.marqueePauseButton !== false) {
            var mqToggle = iconButton('instafeed-marquee-toggle', ICONS.pause, ti.pause);
            mqToggle.addEventListener('click', function () {
              var paused = mqWrap.classList.toggle('is-paused');
              mqToggle.innerHTML = paused ? ICONS.play : ICONS.pause;
              mqToggle.setAttribute('aria-label', paused ? ti.play : ti.pause);
            });
            mqWrap.appendChild(mqToggle);
          }
        } else if (layout === 'shop_slider') {
          var shownShop = Math.min(maxPosts, posts.length);
          container.style.setProperty('--instafeed-slider-cols', Math.max(1, Math.min(cols, shownShop)));
          var shopWrap = el('div', 'instafeed-track-wrap');
          shopWrap.appendChild(container);
          root.appendChild(shopWrap);
          addScrollArrows(shopWrap, container);
        } else if (layout === 'collage') {
          var clWrap = el('div', 'instafeed-collage-wrap');
          clWrap.appendChild(container);
          root.appendChild(clWrap);
          var clItems = Array.prototype.slice.call(container.children);
          container.innerHTML = '';
          var CL_PER_PAGE = 9;
          for (var clStart = 0; clStart < clItems.length; clStart += CL_PER_PAGE) {
            var pageItems = clItems.slice(clStart, clStart + CL_PER_PAGE);
            var smallCount = pageItems.length - 1;
            // One small column per side for up to 4 small posts, else two.
            var sides = smallCount > 4 ? 2 : 1;
            var clCols = sides * 2 + 2;
            var clPage = el('div', 'instafeed-collage-page');
            clPage.style.setProperty('--cl-cols', clCols);
            pageItems[0].style.gridColumn = (sides + 1) + ' / span 2';
            pageItems[0].style.gridRow = '1 / span 2';
            clPage.appendChild(pageItems[0]);
            // Nearest the big post first, alternating left and right, top row first.
            var slots = [
              [sides, 1], [sides + 3, 1], [sides, 2], [sides + 3, 2],
              [sides - 1, 1], [sides + 4, 1], [sides - 1, 2], [sides + 4, 2],
            ];
            pageItems.slice(1).forEach(function (item, i) {
              item.style.gridColumn = String(slots[i][0]);
              item.style.gridRow = String(slots[i][1]);
              clPage.appendChild(item);
            });
            var clSlide = el('div', 'instafeed-collage-slide');
            clSlide.appendChild(clPage);
            container.appendChild(clSlide);
          }
          if (clItems.length > CL_PER_PAGE) {
            addScrollArrows(clWrap, container);
            addScrollDots(clWrap, container);
          }
        } else if (layout === 'masonry') {
          // Never more columns than posts, so a few posts fill the width.
          var masonryCount = Math.max(1, Math.min(maxPosts, posts.length));
          container.style.columnCount = String(Math.min(isMobile ? feed.colsMobile || 2 : feed.colsDesktop || 4, masonryCount));
          root.appendChild(container);
        } else if (layout === 'highlight') {
          var hlWrap = el('div', 'instafeed-highlight-wrap');
          hlWrap.appendChild(container);
          root.appendChild(hlWrap);
          if (!isMobile) {
            // Columns = featured post (2 units) + (columns - 1) small columns.
            // Each page: featured post + two rows of small posts.
            var smallCols = Math.max(1, (feed.colsDesktop || 4) - 1);
            var perPage = 1 + smallCols * 2;
            var items = Array.prototype.slice.call(container.children);
            container.innerHTML = '';
            container.style.setProperty('--instafeed-hl-cols', smallCols + 2);
            for (var start = 0; start < items.length; start += perPage) {
              var page = el('div', 'instafeed-hl-page');
              items.slice(start, start + perPage).forEach(function (item) { page.appendChild(item); });
              container.appendChild(page);
            }
            if (items.length > perPage) {
              addScrollArrows(hlWrap, container);
              addScrollDots(hlWrap, container);
            }
          }
        } else if (layout === 'stacked') {
          root.appendChild(container);
          // Show `rows` rows; the rest scroll inside the box.
          var fitStacked = function () {
            var first = container.firstElementChild;
            if (!first) return;
            var gapPx = parseFloat(getComputedStyle(container).rowGap) || 0;
            container.style.maxHeight = (first.offsetHeight * rows + gapPx * (rows - 1) + 2) + 'px';
          };
          fitStacked();
          window.addEventListener('resize', fitStacked);
        } else {
          if (layout === 'grid' || layout === 'shop_grid') {
            // Never more columns than posts, so a few posts fill the row
            // instead of leaving empty cells; keep each post a sensible size.
            var gridCount = Math.max(1, Math.min(maxPosts, ordered.length));
            var colsD = Math.max(1, Math.min(feed.colsDesktop || 4, gridCount));
            var colsM = Math.max(1, Math.min(feed.colsMobile || 2, gridCount));
            container.style.setProperty('--instafeed-grid-cols-desktop', colsD);
            container.style.setProperty('--instafeed-grid-cols-mobile', colsM);
            if (gridCount < (isMobile ? feed.colsMobile || 2 : feed.colsDesktop || 4)) {
              var activeCols = isMobile ? colsM : colsD;
              container.style.maxWidth = 'calc(' + activeCols + ' * 340px + ' + (activeCols - 1) + ' * var(--instafeed-gap))';
            }
          }
          root.appendChild(container);
        }
      })
      .catch(function () {
        // Product pages stay clean: hide the block instead of an error line.
        if (productId) {
          root.style.display = 'none';
          return;
        }
        root.innerHTML = '<p>' + ti.unableToLoad + '</p>';
      });
  }


  // ---------- Analytics (the app's Analytics page) ----------
  // Counts only (feed views, post clicks, product clicks, add-to-carts), sent
  // in small batches to /apps/instafeed/track. Nothing about the visitor.
  var trackQueue = [];
  var trackTimer = null;
  function trackingAllowed() {
    if (window.Shopify && window.Shopify.designMode) return false; // theme editor
    if (navigator.webdriver) return false; // automated browsers
    // Stores that ask for cookie/analytics consent: respect the answer.
    var privacy = window.Shopify && window.Shopify.customerPrivacy;
    if (privacy && typeof privacy.analyticsProcessingAllowed === 'function') {
      try {
        return privacy.analyticsProcessingAllowed() !== false;
      } catch (e) { /* consent API not ready: allow */ }
    }
    return true;
  }
  function flushTrack() {
    if (trackTimer) {
      clearTimeout(trackTimer);
      trackTimer = null;
    }
    while (trackQueue.length) {
      var body = JSON.stringify({ events: trackQueue.splice(0, 50) });
      var url = '/apps/instafeed/track';
      var sent = false;
      try {
        sent = !!(navigator.sendBeacon && navigator.sendBeacon(url, body));
      } catch (e) { /* fall back to fetch */ }
      if (!sent) {
        try {
          fetch(url, { method: 'POST', body: body, keepalive: true, credentials: 'same-origin' }).catch(function () {});
        } catch (e) { /* ignore */ }
      }
    }
  }
  function track(event) {
    if (!trackingAllowed()) return;
    trackQueue.push(event);
    if (trackQueue.length >= 50) flushTrack();
    else if (!trackTimer) trackTimer = setTimeout(flushTrack, 4000);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushTrack();
  });
  window.addEventListener('pagehide', flushTrack);

  var pending = window.InstafeedQueue || [];
  window.InstafeedQueue = {
    push: function (args) {
      initInstafeed(args[0], args[1]);
    },
  };
  for (var i = 0; i < pending.length; i++) {
    initInstafeed(pending[i][0], pending[i][1]);
  }
})();
