// InstaGallery: Customer photo upload block (blocks/ugc_upload.liquid).
// Shoppers pick a photo; it is shrunk in the browser (longest side 1600px,
// JPEG) and sent to /apps/instafeed/ugc through the app proxy. It shows on
// the store only after the merchant approves it in the app.
(function () {
  'use strict';
  if (window.__instagalleryUgc) return;
  window.__instagalleryUgc = true;

  var ENDPOINT = '/apps/instafeed/ugc';
  var MAX_SIDE = 1600;
  var MAX_BYTES = 5 * 1024 * 1024;

  var I18N = {
    en: {
      heading: 'Share your photo',
      text: 'Show us how you use our products. Your photo may appear on our store.',
      button: 'Share your photo',
      title: 'Share your photo',
      intro: 'Your photo appears on the store after we review it.',
      choose: 'Choose a photo',
      change: 'Change photo',
      caption: 'Caption (optional)',
      name: 'Your name (optional)',
      email: 'Email (optional)',
      emailHint: 'Only the store sees your email.',
      consent: 'I took this photo and allow this store to show it on its website and social media.',
      submit: 'Send photo',
      sending: 'Sending...',
      thanks: 'Thank you! Your photo will appear after the store reviews it.',
      another: 'Send another photo',
      close: 'Close',
      errPhoto: 'Please choose a JPG, PNG or WebP photo.',
      errConsent: 'Please tick the box to give permission.',
      errTooLarge: 'This photo is too large. Please choose a smaller one.',
      errBusy: 'Too many photos right now. Please try again later.',
      errUnavailable: 'Photo uploads aren\'t available right now.',
      errServer: 'Something went wrong. Please try again.',
    },
    es: {
      heading: 'Comparte tu foto',
      text: 'Muéstranos cómo usas nuestros productos. Tu foto puede aparecer en nuestra tienda.',
      button: 'Compartir tu foto',
      title: 'Comparte tu foto',
      intro: 'Tu foto aparecerá en la tienda después de que la revisemos.',
      choose: 'Elige una foto',
      change: 'Cambiar foto',
      caption: 'Texto (opcional)',
      name: 'Tu nombre (opcional)',
      email: 'Correo electrónico (opcional)',
      emailHint: 'Solo la tienda ve tu correo.',
      consent: 'Hice esta foto y permito que esta tienda la muestre en su web y redes sociales.',
      submit: 'Enviar foto',
      sending: 'Enviando...',
      thanks: '¡Gracias! Tu foto aparecerá cuando la tienda la revise.',
      another: 'Enviar otra foto',
      close: 'Cerrar',
      errPhoto: 'Elige una foto JPG, PNG o WebP.',
      errConsent: 'Marca la casilla para dar tu permiso.',
      errTooLarge: 'La foto es demasiado grande. Elige una más pequeña.',
      errBusy: 'Hay demasiadas fotos ahora mismo. Inténtalo más tarde.',
      errUnavailable: 'La subida de fotos no está disponible ahora mismo.',
      errServer: 'Algo salió mal. Inténtalo de nuevo.',
    },
    'pt-BR': {
      heading: 'Compartilhe sua foto',
      text: 'Mostre como você usa nossos produtos. Sua foto pode aparecer na nossa loja.',
      button: 'Compartilhar sua foto',
      title: 'Compartilhe sua foto',
      intro: 'Sua foto aparece na loja depois que a revisarmos.',
      choose: 'Escolha uma foto',
      change: 'Trocar foto',
      caption: 'Legenda (opcional)',
      name: 'Seu nome (opcional)',
      email: 'E-mail (opcional)',
      emailHint: 'Só a loja vê seu e-mail.',
      consent: 'Eu tirei esta foto e permito que esta loja a mostre no site e nas redes sociais.',
      submit: 'Enviar foto',
      sending: 'Enviando...',
      thanks: 'Obrigado! Sua foto vai aparecer depois que a loja a revisar.',
      another: 'Enviar outra foto',
      close: 'Fechar',
      errPhoto: 'Escolha uma foto JPG, PNG ou WebP.',
      errConsent: 'Marque a caixa para dar sua permissão.',
      errTooLarge: 'Esta foto é grande demais. Escolha uma menor.',
      errBusy: 'Muitas fotos no momento. Tente novamente mais tarde.',
      errUnavailable: 'O envio de fotos não está disponível no momento.',
      errServer: 'Algo deu errado. Tente novamente.',
    },
    'pt-PT': {
      heading: 'Partilhe a sua foto',
      text: 'Mostre-nos como usa os nossos produtos. A sua foto pode aparecer na nossa loja.',
      button: 'Partilhar a sua foto',
      title: 'Partilhe a sua foto',
      intro: 'A sua foto aparece na loja depois de a revermos.',
      choose: 'Escolha uma foto',
      change: 'Mudar foto',
      caption: 'Legenda (opcional)',
      name: 'O seu nome (opcional)',
      email: 'E-mail (opcional)',
      emailHint: 'Só a loja vê o seu e-mail.',
      consent: 'Tirei esta foto e autorizo esta loja a mostrá-la no site e nas redes sociais.',
      submit: 'Enviar foto',
      sending: 'A enviar...',
      thanks: 'Obrigado! A sua foto vai aparecer depois de a loja a rever.',
      another: 'Enviar outra foto',
      close: 'Fechar',
      errPhoto: 'Escolha uma foto JPG, PNG ou WebP.',
      errConsent: 'Assinale a caixa para dar a sua autorização.',
      errTooLarge: 'Esta foto é demasiado grande. Escolha uma mais pequena.',
      errBusy: 'Demasiadas fotos neste momento. Tente mais tarde.',
      errUnavailable: 'O envio de fotos não está disponível neste momento.',
      errServer: 'Ocorreu um erro. Tente novamente.',
    },
    ja: {
      heading: '写真をシェア',
      text: '商品の使い方を見せてください。あなたの写真がストアに掲載されるかもしれません。',
      button: '写真をシェアする',
      title: '写真をシェア',
      intro: '確認後、写真がストアに表示されます。',
      choose: '写真を選ぶ',
      change: '写真を変更',
      caption: 'キャプション（任意）',
      name: 'お名前（任意）',
      email: 'メールアドレス（任意）',
      emailHint: 'メールアドレスはストアにのみ表示されます。',
      consent: 'この写真は私が撮影したもので、このストアのウェブサイトとSNSでの掲載を許可します。',
      submit: '写真を送信',
      sending: '送信中...',
      thanks: 'ありがとうございます！ストアの確認後に写真が表示されます。',
      another: '別の写真を送る',
      close: '閉じる',
      errPhoto: 'JPG、PNG、WebPの写真を選んでください。',
      errConsent: '許可するにはチェックを入れてください。',
      errTooLarge: '写真が大きすぎます。小さい写真を選んでください。',
      errBusy: '現在、写真が多すぎます。しばらくしてからもう一度お試しください。',
      errUnavailable: '現在、写真の投稿はご利用いただけません。',
      errServer: '問題が発生しました。もう一度お試しください。',
    },
    fr: {
      heading: 'Partagez votre photo',
      text: 'Montrez-nous comment vous utilisez nos produits. Votre photo pourrait apparaître sur notre boutique.',
      button: 'Partager votre photo',
      title: 'Partagez votre photo',
      intro: 'Votre photo apparaîtra sur la boutique après vérification.',
      choose: 'Choisir une photo',
      change: 'Changer de photo',
      caption: 'Légende (facultatif)',
      name: 'Votre nom (facultatif)',
      email: 'E-mail (facultatif)',
      emailHint: 'Seule la boutique voit votre e-mail.',
      consent: 'J\'ai pris cette photo et j\'autorise cette boutique à l\'afficher sur son site et ses réseaux sociaux.',
      submit: 'Envoyer la photo',
      sending: 'Envoi...',
      thanks: 'Merci ! Votre photo apparaîtra après vérification par la boutique.',
      another: 'Envoyer une autre photo',
      close: 'Fermer',
      errPhoto: 'Choisissez une photo JPG, PNG ou WebP.',
      errConsent: 'Cochez la case pour donner votre autorisation.',
      errTooLarge: 'Cette photo est trop lourde. Choisissez-en une plus petite.',
      errBusy: 'Trop de photos pour le moment. Réessayez plus tard.',
      errUnavailable: 'L\'envoi de photos n\'est pas disponible pour le moment.',
      errServer: 'Une erreur s\'est produite. Veuillez réessayer.',
    },
    de: {
      heading: 'Teilen Sie Ihr Foto',
      text: 'Zeigen Sie uns, wie Sie unsere Produkte nutzen. Ihr Foto erscheint vielleicht in unserem Shop.',
      button: 'Foto teilen',
      title: 'Teilen Sie Ihr Foto',
      intro: 'Ihr Foto erscheint im Shop, nachdem wir es geprüft haben.',
      choose: 'Foto auswählen',
      change: 'Foto ändern',
      caption: 'Bildunterschrift (optional)',
      name: 'Ihr Name (optional)',
      email: 'E-Mail (optional)',
      emailHint: 'Nur der Shop sieht Ihre E-Mail.',
      consent: 'Ich habe dieses Foto aufgenommen und erlaube diesem Shop, es auf seiner Website und in sozialen Medien zu zeigen.',
      submit: 'Foto senden',
      sending: 'Wird gesendet...',
      thanks: 'Vielen Dank! Ihr Foto erscheint, sobald der Shop es geprüft hat.',
      another: 'Weiteres Foto senden',
      close: 'Schließen',
      errPhoto: 'Bitte wählen Sie ein JPG-, PNG- oder WebP-Foto.',
      errConsent: 'Bitte setzen Sie das Häkchen, um Ihre Erlaubnis zu geben.',
      errTooLarge: 'Dieses Foto ist zu groß. Bitte wählen Sie ein kleineres.',
      errBusy: 'Gerade sind es zu viele Fotos. Bitte versuchen Sie es später erneut.',
      errUnavailable: 'Foto-Uploads sind gerade nicht verfügbar.',
      errServer: 'Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut.',
    },
    it: {
      heading: 'Condividi la tua foto',
      text: 'Mostraci come usi i nostri prodotti. La tua foto potrebbe apparire nel nostro negozio.',
      button: 'Condividi la tua foto',
      title: 'Condividi la tua foto',
      intro: 'La tua foto apparirà nel negozio dopo la nostra revisione.',
      choose: 'Scegli una foto',
      change: 'Cambia foto',
      caption: 'Didascalia (facoltativa)',
      name: 'Il tuo nome (facoltativo)',
      email: 'Email (facoltativa)',
      emailHint: 'Solo il negozio vede la tua email.',
      consent: 'Ho scattato questa foto e autorizzo questo negozio a mostrarla sul sito e sui social.',
      submit: 'Invia foto',
      sending: 'Invio...',
      thanks: 'Grazie! La tua foto apparirà dopo la revisione del negozio.',
      another: 'Invia un\'altra foto',
      close: 'Chiudi',
      errPhoto: 'Scegli una foto JPG, PNG o WebP.',
      errConsent: 'Seleziona la casella per dare il tuo consenso.',
      errTooLarge: 'Questa foto è troppo grande. Scegline una più piccola.',
      errBusy: 'Troppe foto in questo momento. Riprova più tardi.',
      errUnavailable: 'Il caricamento delle foto non è disponibile al momento.',
      errServer: 'Si è verificato un errore. Riprova.',
    },
    sv: {
      heading: 'Dela ditt foto',
      text: 'Visa hur du använder våra produkter. Ditt foto kan visas i vår butik.',
      button: 'Dela ditt foto',
      title: 'Dela ditt foto',
      intro: 'Ditt foto visas i butiken när vi har granskat det.',
      choose: 'Välj ett foto',
      change: 'Byt foto',
      caption: 'Bildtext (valfritt)',
      name: 'Ditt namn (valfritt)',
      email: 'E-post (valfritt)',
      emailHint: 'Bara butiken ser din e-post.',
      consent: 'Jag har tagit det här fotot och låter butiken visa det på sin webbplats och i sociala medier.',
      submit: 'Skicka foto',
      sending: 'Skickar...',
      thanks: 'Tack! Ditt foto visas när butiken har granskat det.',
      another: 'Skicka ett till foto',
      close: 'Stäng',
      errPhoto: 'Välj ett foto i JPG, PNG eller WebP.',
      errConsent: 'Kryssa i rutan för att ge ditt tillstånd.',
      errTooLarge: 'Fotot är för stort. Välj ett mindre.',
      errBusy: 'För många foton just nu. Försök igen senare.',
      errUnavailable: 'Det går inte att ladda upp foton just nu.',
      errServer: 'Något gick fel. Försök igen.',
    },
    da: {
      heading: 'Del dit foto',
      text: 'Vis os, hvordan du bruger vores produkter. Dit foto kan blive vist i vores butik.',
      button: 'Del dit foto',
      title: 'Del dit foto',
      intro: 'Dit foto vises i butikken, når vi har gennemgået det.',
      choose: 'Vælg et foto',
      change: 'Skift foto',
      caption: 'Billedtekst (valgfrit)',
      name: 'Dit navn (valgfrit)',
      email: 'E-mail (valgfrit)',
      emailHint: 'Kun butikken kan se din e-mail.',
      consent: 'Jeg har taget dette foto og giver butikken lov til at vise det på sin hjemmeside og sociale medier.',
      submit: 'Send foto',
      sending: 'Sender...',
      thanks: 'Tak! Dit foto vises, når butikken har gennemgået det.',
      another: 'Send et andet foto',
      close: 'Luk',
      errPhoto: 'Vælg et JPG-, PNG- eller WebP-foto.',
      errConsent: 'Sæt kryds i feltet for at give din tilladelse.',
      errTooLarge: 'Fotoet er for stort. Vælg et mindre.',
      errBusy: 'For mange fotos lige nu. Prøv igen senere.',
      errUnavailable: 'Upload af fotos er ikke tilgængelig lige nu.',
      errServer: 'Noget gik galt. Prøv igen.',
    },
    nl: {
      heading: 'Deel je foto',
      text: 'Laat zien hoe je onze producten gebruikt. Je foto kan in onze winkel verschijnen.',
      button: 'Deel je foto',
      title: 'Deel je foto',
      intro: 'Je foto verschijnt in de winkel nadat we hem hebben bekeken.',
      choose: 'Kies een foto',
      change: 'Andere foto',
      caption: 'Bijschrift (optioneel)',
      name: 'Je naam (optioneel)',
      email: 'E-mail (optioneel)',
      emailHint: 'Alleen de winkel ziet je e-mailadres.',
      consent: 'Ik heb deze foto gemaakt en geef deze winkel toestemming om hem op de website en sociale media te tonen.',
      submit: 'Foto versturen',
      sending: 'Versturen...',
      thanks: 'Bedankt! Je foto verschijnt nadat de winkel hem heeft bekeken.',
      another: 'Nog een foto versturen',
      close: 'Sluiten',
      errPhoto: 'Kies een JPG-, PNG- of WebP-foto.',
      errConsent: 'Vink het vakje aan om toestemming te geven.',
      errTooLarge: 'Deze foto is te groot. Kies een kleinere.',
      errBusy: 'Te veel foto\'s op dit moment. Probeer het later opnieuw.',
      errUnavailable: 'Foto\'s uploaden is op dit moment niet mogelijk.',
      errServer: 'Er ging iets mis. Probeer het opnieuw.',
    },
    nb: {
      heading: 'Del bildet ditt',
      text: 'Vis oss hvordan du bruker produktene våre. Bildet ditt kan bli vist i butikken vår.',
      button: 'Del bildet ditt',
      title: 'Del bildet ditt',
      intro: 'Bildet ditt vises i butikken etter at vi har sett gjennom det.',
      choose: 'Velg et bilde',
      change: 'Bytt bilde',
      caption: 'Bildetekst (valgfritt)',
      name: 'Navnet ditt (valgfritt)',
      email: 'E-post (valgfritt)',
      emailHint: 'Bare butikken ser e-posten din.',
      consent: 'Jeg har tatt dette bildet og lar butikken vise det på nettstedet og i sosiale medier.',
      submit: 'Send bilde',
      sending: 'Sender...',
      thanks: 'Takk! Bildet ditt vises når butikken har sett gjennom det.',
      another: 'Send et bilde til',
      close: 'Lukk',
      errPhoto: 'Velg et JPG-, PNG- eller WebP-bilde.',
      errConsent: 'Huk av i boksen for å gi tillatelse.',
      errTooLarge: 'Bildet er for stort. Velg et mindre.',
      errBusy: 'For mange bilder akkurat nå. Prøv igjen senere.',
      errUnavailable: 'Opplasting av bilder er ikke tilgjengelig akkurat nå.',
      errServer: 'Noe gikk galt. Prøv igjen.',
    },
    'zh-CN': {
      heading: '分享您的照片',
      text: '展示您如何使用我们的产品。您的照片可能会出现在我们的商店中。',
      button: '分享您的照片',
      title: '分享您的照片',
      intro: '您的照片经我们审核后会显示在商店中。',
      choose: '选择照片',
      change: '更换照片',
      caption: '说明（可选）',
      name: '您的姓名（可选）',
      email: '电子邮件（可选）',
      emailHint: '只有商店能看到您的电子邮件。',
      consent: '这张照片由我本人拍摄，我允许本商店在其网站和社交媒体上展示。',
      submit: '发送照片',
      sending: '正在发送...',
      thanks: '谢谢！商店审核后您的照片就会显示。',
      another: '再发送一张照片',
      close: '关闭',
      errPhoto: '请选择 JPG、PNG 或 WebP 格式的照片。',
      errConsent: '请勾选此框以表示同意。',
      errTooLarge: '照片太大，请选择较小的照片。',
      errBusy: '目前照片太多，请稍后再试。',
      errUnavailable: '目前无法上传照片。',
      errServer: '出了点问题，请重试。',
    },
    ko: {
      heading: '사진 공유하기',
      text: '저희 제품을 어떻게 사용하시는지 보여 주세요. 회원님의 사진이 스토어에 소개될 수 있습니다.',
      button: '사진 공유하기',
      title: '사진 공유하기',
      intro: '검토 후 사진이 스토어에 표시됩니다.',
      choose: '사진 선택',
      change: '사진 변경',
      caption: '캡션(선택 사항)',
      name: '이름(선택 사항)',
      email: '이메일(선택 사항)',
      emailHint: '이메일은 스토어만 볼 수 있습니다.',
      consent: '이 사진은 제가 직접 찍었으며, 이 스토어가 웹사이트와 소셜 미디어에 게시하는 것을 허락합니다.',
      submit: '사진 보내기',
      sending: '보내는 중...',
      thanks: '감사합니다! 스토어에서 검토한 후 사진이 표시됩니다.',
      another: '다른 사진 보내기',
      close: '닫기',
      errPhoto: 'JPG, PNG 또는 WebP 사진을 선택하세요.',
      errConsent: '허락하시려면 확인란을 선택하세요.',
      errTooLarge: '사진이 너무 큽니다. 더 작은 사진을 선택하세요.',
      errBusy: '지금은 사진이 너무 많습니다. 나중에 다시 시도하세요.',
      errUnavailable: '지금은 사진을 올릴 수 없습니다.',
      errServer: '문제가 발생했습니다. 다시 시도하세요.',
    },
    tr: {
      heading: 'Fotoğrafınızı paylaşın',
      text: 'Ürünlerimizi nasıl kullandığınızı gösterin. Fotoğrafınız mağazamızda yer alabilir.',
      button: 'Fotoğrafını paylaş',
      title: 'Fotoğrafınızı paylaşın',
      intro: 'Fotoğrafınız incelememizden sonra mağazada görünür.',
      choose: 'Bir fotoğraf seçin',
      change: 'Fotoğrafı değiştir',
      caption: 'Açıklama (isteğe bağlı)',
      name: 'Adınız (isteğe bağlı)',
      email: 'E-posta (isteğe bağlı)',
      emailHint: 'E-postanızı yalnızca mağaza görür.',
      consent: 'Bu fotoğrafı ben çektim ve bu mağazanın web sitesinde ve sosyal medyada göstermesine izin veriyorum.',
      submit: 'Fotoğrafı gönder',
      sending: 'Gönderiliyor...',
      thanks: 'Teşekkürler! Fotoğrafınız mağaza inceledikten sonra görünecek.',
      another: 'Başka bir fotoğraf gönder',
      close: 'Kapat',
      errPhoto: 'Lütfen JPG, PNG veya WebP bir fotoğraf seçin.',
      errConsent: 'İzin vermek için lütfen kutuyu işaretleyin.',
      errTooLarge: 'Bu fotoğraf çok büyük. Lütfen daha küçük bir tane seçin.',
      errBusy: 'Şu anda çok fazla fotoğraf var. Lütfen daha sonra tekrar deneyin.',
      errUnavailable: 'Fotoğraf yükleme şu anda kullanılamıyor.',
      errServer: 'Bir sorun oluştu. Lütfen tekrar deneyin.',
    },
  };

  // The language the shopper is viewing the store in. Mirrors
  // normalizeLocale in app/i18n/locales.ts; English when unsupported.
  function matchLocale(code) {
    var value = String(code || '').trim().replace('_', '-').toLowerCase();
    if (!value) return '';
    for (var key in I18N) {
      if (key.toLowerCase() === value) return key;
    }
    var base = value.split('-')[0];
    if (base === 'pt') return value === 'pt' || value === 'pt-br' ? 'pt-BR' : 'pt-PT';
    if (base === 'zh') return 'zh-CN';
    if (base === 'no' || base === 'nn' || base === 'nb') return 'nb';
    return I18N[base] ? base : '';
  }
  var locale = matchLocale(window.Shopify && window.Shopify.locale) || matchLocale(document.documentElement.lang) || 'en';
  var t = I18N[locale] || I18N.en;

  var enabledPromise = null;
  function checkEnabled() {
    if (!enabledPromise) {
      enabledPromise = fetch(ENDPOINT, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
        .then(function (res) { return res.ok ? res.json() : { enabled: false }; })
        .then(function (data) { return Boolean(data && data.enabled); })
        .catch(function () { return false; });
    }
    return enabledPromise;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  var uid = 0;
  function field(labelText, control, hint) {
    var id = 'ig-ugc-' + ++uid;
    var label = el('label', 'ig-ugc__field');
    label.setAttribute('for', id);
    label.appendChild(document.createTextNode(labelText));
    control.id = id;
    label.appendChild(control);
    if (hint) label.appendChild(el('span', 'ig-ugc__hint', hint));
    return label;
  }

  // Photo -> JPEG blob, longest side at most MAX_SIDE (white behind transparency).
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var width = img.naturalWidth;
        var height = img.naturalHeight;
        var scale = Math.min(1, MAX_SIDE / Math.max(width, height));
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error('encode'));
        }, 'image/jpeg', 0.85);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('decode'));
      };
      img.src = url;
    });
  }

  var ERRORS = {
    invalid: 'errPhoto',
    consent: 'errConsent',
    too_large: 'errTooLarge',
    busy: 'errBusy',
    unavailable: 'errUnavailable',
    server: 'errServer',
  };

  function buildDialog(root) {
    var dialog = el('dialog', 'ig-ugc-dialog');
    dialog.setAttribute('aria-labelledby', 'ig-ugc-title-' + ++uid);
    var inner = el('div', 'ig-ugc-dialog__inner');
    var head = el('div', 'ig-ugc-dialog__head');
    var title = el('h2', 'ig-ugc-dialog__title', t.title);
    title.id = dialog.getAttribute('aria-labelledby');
    var close = el('button', 'ig-ugc__close', '\u00d7');
    close.type = 'button';
    close.setAttribute('aria-label', t.close);
    close.addEventListener('click', function () { dialog.close(); });
    head.appendChild(title);
    head.appendChild(close);
    inner.appendChild(head);
    inner.appendChild(el('p', 'ig-ugc-dialog__intro', t.intro));

    var form = el('form', 'ig-ugc__form');
    form.noValidate = true;

    var drop = el('label', 'ig-ugc__drop');
    var dropText = el('span', null, t.choose);
    var preview = el('img', 'ig-ugc__preview');
    preview.alt = '';
    preview.hidden = true;
    var file = document.createElement('input');
    file.type = 'file';
    file.accept = 'image/*';
    file.setAttribute('aria-label', t.choose);
    drop.appendChild(dropText);
    drop.appendChild(preview);
    drop.appendChild(file);
    form.appendChild(drop);

    var caption = document.createElement('textarea');
    caption.maxLength = 500;
    caption.name = 'caption';
    form.appendChild(field(t.caption, caption));
    var name = document.createElement('input');
    name.type = 'text';
    name.maxLength = 80;
    name.autocomplete = 'name';
    form.appendChild(field(t.name, name));
    var email = document.createElement('input');
    email.type = 'email';
    email.maxLength = 191;
    email.autocomplete = 'email';
    form.appendChild(field(t.email, email, t.emailHint));

    var trapWrap = el('div', 'ig-ugc__trap');
    trapWrap.setAttribute('aria-hidden', 'true');
    var trap = document.createElement('input');
    trap.type = 'text';
    trap.tabIndex = -1;
    trap.autocomplete = 'off';
    trapWrap.appendChild(trap);
    form.appendChild(trapWrap);

    var consentLabel = el('label', 'ig-ugc__consent');
    var consent = document.createElement('input');
    consent.type = 'checkbox';
    consentLabel.appendChild(consent);
    consentLabel.appendChild(el('span', null, t.consent));
    form.appendChild(consentLabel);

    var error = el('p', 'ig-ugc__error');
    error.setAttribute('role', 'alert');
    form.appendChild(error);
    var submit = el('button', 'ig-ugc__submit', t.submit);
    submit.type = 'submit';
    form.appendChild(submit);
    inner.appendChild(form);

    var done = el('div', 'ig-ugc__done');
    done.hidden = true;
    var check = el('span', 'ig-ugc__check');
    check.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    done.appendChild(check);
    done.appendChild(el('p', null, t.thanks));
    var again = el('button', 'ig-ugc__submit', t.another);
    again.type = 'button';
    done.appendChild(again);
    inner.appendChild(done);
    dialog.appendChild(inner);

    var previewUrl = '';
    function setPreview(selected) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = selected ? URL.createObjectURL(selected) : '';
      preview.hidden = !selected;
      if (selected) preview.src = previewUrl;
      else preview.removeAttribute('src');
      dropText.hidden = Boolean(selected);
      file.setAttribute('aria-label', selected ? t.change : t.choose);
    }
    function reset() {
      form.reset();
      setPreview(null);
      error.textContent = '';
      submit.disabled = false;
      submit.textContent = t.submit;
      form.hidden = false;
      done.hidden = true;
    }
    file.addEventListener('change', function () {
      error.textContent = '';
      setPreview(file.files && file.files[0] ? file.files[0] : null);
    });
    again.addEventListener('click', reset);
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) dialog.close();
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      error.textContent = '';
      var selected = file.files && file.files[0];
      if (!selected || (selected.type && selected.type.indexOf('image/') !== 0)) {
        error.textContent = t.errPhoto;
        return;
      }
      if (!consent.checked) {
        error.textContent = t.errConsent;
        return;
      }
      submit.disabled = true;
      submit.textContent = t.sending;
      shrink(selected)
        .then(function (blob) {
          if (blob.size > MAX_BYTES) throw { code: 'too_large' };
          var data = new FormData();
          data.append('photo', blob, 'photo.jpg');
          data.append('caption', caption.value);
          data.append('name', name.value);
          data.append('email', email.value);
          data.append('product', root.dataset.product || '');
          data.append('consent', '1');
          data.append('website', trap.value);
          return fetch(ENDPOINT, { method: 'POST', body: data, credentials: 'same-origin', headers: { Accept: 'application/json' } });
        }, function () {
          throw { code: 'invalid' };
        })
        .then(function (res) {
          return res.json().catch(function () { return { ok: false, error: 'server' }; });
        })
        .then(function (result) {
          if (!result || !result.ok) throw { code: (result && result.error) || 'server' };
          form.hidden = true;
          done.hidden = false;
          again.focus();
        })
        .catch(function (failure) {
          var key = ERRORS[failure && failure.code] || 'errServer';
          error.textContent = t[key];
          submit.disabled = false;
          submit.textContent = t.submit;
        });
    });

    dialog.addEventListener('close', function () {
      if (!done.hidden) reset();
    });
    return dialog;
  }

  function init(root) {
    if (root.dataset.igUgcReady) return;
    root.dataset.igUgcReady = '1';
    root.hidden = true;
    checkEnabled().then(function (enabled) {
      var designMode = Boolean(window.Shopify && window.Shopify.designMode);
      if (!enabled) {
        // Hidden for shoppers. In the theme editor, say why.
        if (designMode) {
          root.appendChild(el('p', 'ig-ugc__note', 'Customer photo uploads need the InstaGallery Basic or Pro plan. This block is hidden on your store until then.'));
          root.hidden = false;
        }
        return;
      }
      var heading = root.dataset.heading || t.heading;
      var text = root.dataset.text || t.text;
      root.appendChild(el('h2', 'ig-ugc__heading', heading));
      if (text) root.appendChild(el('p', 'ig-ugc__text', text));
      var open = el('button', 'ig-ugc__open', root.dataset.button || t.button);
      open.type = 'button';
      open.setAttribute('aria-haspopup', 'dialog');
      var dialog = null;
      open.addEventListener('click', function () {
        if (!dialog) {
          dialog = buildDialog(root);
          document.body.appendChild(dialog);
        }
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      });
      root.appendChild(open);
      root.hidden = false;
    });
  }

  function initAll() {
    document.querySelectorAll('.ig-ugc').forEach(init);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
  // Theme editor: blocks are re-rendered without a page load.
  document.addEventListener('shopify:section:load', initAll);
  document.addEventListener('shopify:block:select', initAll);
})();
