/* ============================================================
   Güncelleme penceresi kendiliğinden açılsın mı? — SAF karar (React'siz, testli).

   v2.5.4 hata: tarayıcıda da her yeni sürümün ilk açılışında "Güncelleme var →
   Şimdi güncelle" penceresi çıkıyordu. Oysa web'de güncellenecek bir şey YOK:
   service worker gezinmeyi ağdan, HTTP önbelleğini atlayarak getirir
   (sw.js `cache: "reload"`), yani pencere açıldığında yeni bundle ZATEN
   çalışıyordur. Eski web dalı "sunucuda yeni sürüm var mı" diye bakmıyordu,
   yalnız "bu sürümü bu tarayıcıda ilk kez mi görüyorum" diye bakıyordu
   (APP_VERSION ≠ localStorage) → "Şimdi güncelle" düğmesi sayfayı aynı sürüme
   yeniliyordu. Gerçek bir güncelleme yalnız masaüstünde (Tauri updater) var.
   Yenilikler web'de "ℹ Neler değişti" penceresinden okunmaya devam eder.
   ============================================================ */

/* tauri: masaüstü kabuğunda mı · newVersion: updater'ın bulduğu sürüm ("" = yok)
   dismissed: "Sonra" denen sürüm · critical: güncelleme notunda "critical" var mı */
export function shouldAutoOpenUpdate({ tauri, newVersion, dismissed, critical }) {
  if (!tauri) return false;          // web: çalışan bundle zaten en yenisi
  if (!newVersion) return false;     // updater güncelleme bulmadı
  return !!critical || dismissed !== newVersion;
}
