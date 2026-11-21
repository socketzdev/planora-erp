/** Resize client-side before sending images to the authenticated admin API.
 * SVG/GIF are never accepted: only PNG, JPEG or WebP raster sources. */
export async function prepareCompanyImage(file: File, kind: "logo" | "banner"): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Escolha uma imagem PNG, JPG ou WebP.")
  }
  if (file.size > 12_000_000) throw new Error("Imagem acima de 12 MB. Escolha um arquivo menor.")
  const objectUrl = URL.createObjectURL(file)
  const img = new Image()
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error("Não foi possível abrir essa imagem."))
      img.src = objectUrl
    })
    if (!img.naturalWidth || !img.naturalHeight ||
      img.naturalWidth * img.naturalHeight > 24_000_000) {
      throw new Error("Dimensões da imagem são grandes demais.")
    }
    const targetWidth = kind === "logo" ? 420 : 1400
    const targetHeight = kind === "logo" ? 420 : 440
    const maxBytes = kind === "logo" ? 256_000 : 768_000
    // Crop to a profile-friendly aspect ratio, centered in the uploaded artwork.
    const sourceRatio = img.naturalWidth / img.naturalHeight
    const targetRatio = targetWidth / targetHeight
    const sourceWidth = sourceRatio > targetRatio ? img.naturalHeight * targetRatio : img.naturalWidth
    const sourceHeight = sourceRatio > targetRatio ? img.naturalHeight : img.naturalWidth / targetRatio
    const sx = (img.naturalWidth - sourceWidth) / 2
    const sy = (img.naturalHeight - sourceHeight) / 2
    for (const scale of [1, 0.75, 0.55]) {
      const canvas = document.createElement("canvas")
      canvas.width = Math.round(targetWidth * scale)
      canvas.height = Math.round(targetHeight * scale)
      const ctx = canvas.getContext("2d")
      if (!ctx) throw new Error("Seu navegador não conseguiu processar a imagem.")
      ctx.drawImage(img, sx, sy, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.84, 0.7, 0.55]) {
        const dataUrl = canvas.toDataURL("image/webp", quality)
        if (dataUrl.startsWith("data:image/webp;base64,") &&
          Math.floor((dataUrl.length - dataUrl.indexOf(",") - 1) * 0.75) <= maxBytes) {
          return dataUrl
        }
      }
    }
    throw new Error("A imagem ainda ficou grande. Escolha outra foto ou reduza sua resolução.")
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
