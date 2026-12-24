/**
 * Kameradan kaba mesafe tahmini (teşhis amaçlı, `?bakis`).
 *
 * MediaPipe kameranın gerçek iç parametrelerini (focal length) vermiyor; bu
 * yüzden tahmin pinhole kamera modeliyle, tipik bir webcam yatay görüş açısı
 * ve ortalama yüz genişliği (bitemporal, features.ts `face_scale`) varsayılarak
 * yapılır. Kameradan kameraya, kişiden kişiye ±%15-20 sapabilir — amaç mutlak
 * doğruluk değil, cetvel yokken bir denemeden diğerine mesafeyi SABİT
 * TUTABİLMEK (9 Aralık mesafe deneyleri notu).
 */

/** Yetişkin bitemporal (şakak-şakak) yüz genişliği ortalaması, cm. */
const ASSUMED_FACE_WIDTH_CM = 14;
/** Tipik dizüstü/webcam yatay görüş açısı, 4:3 görüntüde. */
const ASSUMED_HORIZONTAL_FOV_DEG = 60;
/**
 * Yukarıdaki açı 640x480 (4:3) içindir. 16:9 görüntü aynı yükseklikte yanlardan
 * daha geniş görür (varsayım: kamera 4:3'ü yanlardan kırparak veriyor); aynı
 * uzaklıktaki yüz karede daha küçük kalır ve düzeltilmezse mesafe 4/3 kat
 * büyük çıkar (23 Aralık: normal oturuşta 56-60 cm yazıyordu).
 */
const FOV_ASPECT = 4 / 3;

/** `features.ts` `face_scale` (FACE_LEFT–FACE_RIGHT, normalize) → tahmini cm. */
export function estimateDistanceCm(faceScale: number, aspect = FOV_ASPECT): number | null {
  if (faceScale <= 0 || !(aspect > 0)) return null;
  const halfFovRad = ((ASSUMED_HORIZONTAL_FOV_DEG / 2) * Math.PI) / 180;
  return ASSUMED_FACE_WIDTH_CM / (2 * faceScale * Math.tan(halfFovRad) * (aspect / FOV_ASPECT));
}
