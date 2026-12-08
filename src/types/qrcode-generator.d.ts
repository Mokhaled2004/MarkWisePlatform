declare module "qrcode-generator" {
  interface QRCode {
    addData(data: string, mode?: string): void;
    make(): void;
    getModuleCount(): number;
    isDark(row: number, col: number): boolean;
  }
  interface QRCodeFactory {
    (typeNumber: number, errorCorrectionLevel: "L" | "M" | "Q" | "H"): QRCode;
    stringToBytesFuncs: Record<string, (s: string) => number[]>;
    stringToBytes: (s: string) => number[];
  }
  const qrcode: QRCodeFactory;
  export = qrcode;
}
