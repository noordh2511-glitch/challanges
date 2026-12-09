/**
 * إزالة شاشة الانترو الحاجبة لعرض الصفحة الرئيسية فوراً لجميع الزوار ومحركات البحث
 */
(function () {
  "use strict";

  function initIntroSplash() {
    const splashEl = document.getElementById("almaidan-intro-splash");
    if (!splashEl) return;
    splashEl.style.pointerEvents = "none";
    splashEl.hidden = true;
    if (splashEl.parentNode) {
      splashEl.parentNode.removeChild(splashEl);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initIntroSplash, { once: true });
  } else {
    initIntroSplash();
  }
})();
