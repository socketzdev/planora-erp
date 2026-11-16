declare const qrcode: (version: number, correctionLevel: "L" | "M" | "Q" | "H") => {
  addData(data: string, mode?: "Byte"): void
  make(): void
  getModuleCount(): number
  isDark(row: number, column: number): boolean
}
export default qrcode
