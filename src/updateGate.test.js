import { describe, it, expect } from "vitest";
import { shouldAutoOpenUpdate } from "./updateGate";

describe("shouldAutoOpenUpdate — güncelleme penceresi yalnız gerçek güncellemede", () => {
  it("web'de HİÇ açılmaz: tarayıcı zaten yeni bundle'ı çalıştırıyor (v2.5.4 hatası)", () => {
    expect(shouldAutoOpenUpdate({ tauri: false, newVersion: "v2.5.4", dismissed: "" })).toBe(false);
    // kritik işaret bile web'de anlamsız — kurulacak bir şey yok
    expect(shouldAutoOpenUpdate({ tauri: false, newVersion: "v2.5.4", dismissed: "", critical: true })).toBe(false);
  });

  it("masaüstü: yeni sürüm bulunduysa açılır", () => {
    expect(shouldAutoOpenUpdate({ tauri: true, newVersion: "v2.5.4", dismissed: "" })).toBe(true);
  });

  it("masaüstü: güncelleme yoksa açılmaz", () => {
    expect(shouldAutoOpenUpdate({ tauri: true, newVersion: "", dismissed: "" })).toBe(false);
  });

  it("masaüstü: 'Sonra' denen sürüm bir daha kendiliğinden açılmaz, sonraki sürüm açılır", () => {
    expect(shouldAutoOpenUpdate({ tauri: true, newVersion: "v2.5.4", dismissed: "v2.5.4" })).toBe(false);
    expect(shouldAutoOpenUpdate({ tauri: true, newVersion: "v2.5.5", dismissed: "v2.5.4" })).toBe(true);
  });

  it("masaüstü: kritik güncelleme 'Sonra' denmiş olsa da açılır", () => {
    expect(shouldAutoOpenUpdate({ tauri: true, newVersion: "v2.5.4", dismissed: "v2.5.4", critical: true })).toBe(true);
  });
});
