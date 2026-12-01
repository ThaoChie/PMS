export function extractTransitionErrorMessage(err: any): string {
  const serverMsg = err?.response?.data?.message;
  if (typeof serverMsg === 'string' && serverMsg.trim()) {
    return serverMsg.trim();
  }
  const msg = typeof err?.message === 'string' ? err.message.trim() : '';
  if (msg === 'Network Error' || msg === 'Failed to fetch') {
    return 'Mất kết nối mạng. Vui lòng kiểm tra kết nối và thử lại.';
  }
  return msg || 'Chuyển trạng thái không thành công';
}

export async function submitTransitionWithGuard(params: {
  isSubmitting: boolean;
  setSubmitting: (val: boolean) => void;
  setErrorMsg: (msg: string | null) => void;
  execute: () => void | Promise<void>;
}): Promise<boolean> {
  if (params.isSubmitting) return false;
  params.setErrorMsg(null);
  params.setSubmitting(true);
  try {
    await params.execute();
    return true;
  } catch (err: any) {
    params.setErrorMsg(extractTransitionErrorMessage(err));
    return false;
  } finally {
    params.setSubmitting(false);
  }
}
