/** Theme and emoji uploads retain their original format, transparency, frames and resolution. */
export async function readImageUpload(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件')
  if (file.size > 10 * 1024 * 1024) throw new Error('图片文件太大，请选择小于10MB的图片')
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(file)
  })
  await new Promise<void>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('图片无法解码，请选择有效的图片文件'))
    image.src = url
  })
  return url
}
