/**
 * Trích xuất thông báo lỗi dễ hiểu từ phản hồi Blob JSON, AxiosError hoặc mất kết nối mạng khi xuất tệp.
 */
export async function extractExportErrorMessage(
  err: any,
  format: 'xlsx' | 'csv',
): Promise<string> {
  const defaultMsg = `Lỗi khi xuất tệp ${format.toUpperCase()}`;

  try {
    let blobToRead: Blob | null = null;
    if (err instanceof Blob) {
      blobToRead = err;
    } else if (err?.response?.data instanceof Blob) {
      blobToRead = err.response.data;
    }

    if (blobToRead && typeof blobToRead.text === 'function') {
      const text = await blobToRead.text();
      if (text) {
        try {
          const parsed = JSON.parse(text);
          if (typeof parsed?.message === 'string' && parsed.message.trim()) {
            return parsed.message.trim();
          }
        } catch {
          // Blob không phải JSON
        }
      }
    }
  } catch {
    // Bỏ qua lỗi đọc blob, rơi về fallback bên dưới
  }

  const responseMsg = err?.response?.data?.message;
  if (typeof responseMsg === 'string' && responseMsg.trim()) {
    return responseMsg.trim();
  }

  const rawMessage = typeof err?.message === 'string' ? err.message.trim() : '';
  if (
    rawMessage === 'Network Error' ||
    rawMessage === 'Failed to fetch' ||
    rawMessage.toLowerCase().includes('network error')
  ) {
    return 'Mất kết nối mạng. Vui lòng kiểm tra kết nối và thử lại.';
  }

  if (err?.response?.status === 403) {
    return 'Bạn không có quyền xuất dữ liệu cho dự án này.';
  }

  return rawMessage || defaultMsg;
}
