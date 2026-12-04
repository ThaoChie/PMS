import { describe, it, expect } from 'vitest';
import { extractExportErrorMessage } from '../features/issues/utils/exportError';

describe('extractExportErrorMessage', () => {
  it('extracts backend error message from Blob JSON for both csv and xlsx', async () => {
    const limitErrBlob = new Blob(
      [JSON.stringify({ message: 'Vượt quá giới hạn xuất dữ liệu (10000 dòng). Vui lòng thu hẹp bộ lọc.' })],
      { type: 'application/json' },
    );

    const csvMsg = await extractExportErrorMessage({ response: { data: limitErrBlob } }, 'csv');
    const xlsxMsg = await extractExportErrorMessage({ response: { data: limitErrBlob } }, 'xlsx');

    expect(csvMsg).toBe('Vượt quá giới hạn xuất dữ liệu (10000 dòng). Vui lòng thu hẹp bộ lọc.');
    expect(xlsxMsg).toBe('Vượt quá giới hạn xuất dữ liệu (10000 dòng). Vui lòng thu hẹp bộ lọc.');
  });

  it('returns clear Vietnamese offline/network message on Network Error for CSV', async () => {
    const msg = await extractExportErrorMessage(new Error('Network Error'), 'csv');
    expect(msg).toBe('Mất kết nối mạng. Vui lòng kiểm tra kết nối và thử lại.');
  });

  it('handles 403 forbidden error message cleanly', async () => {
    const forbiddenBlob = new Blob(
      [JSON.stringify({ message: 'Bạn không có quyền truy cập dự án này để xuất dữ liệu' })],
      { type: 'application/json' },
    );
    const msg = await extractExportErrorMessage(forbiddenBlob, 'csv');
    expect(msg).toBe('Bạn không có quyền truy cập dự án này để xuất dữ liệu');

    const statusOnlyMsg = await extractExportErrorMessage({ response: { status: 403 } }, 'csv');
    expect(statusOnlyMsg).toBe('Bạn không có quyền xuất dữ liệu cho dự án này.');
  });

  it('falls back to default format error message when error details are empty', async () => {
    expect(await extractExportErrorMessage({}, 'csv')).toBe('Lỗi khi xuất tệp CSV');
    expect(await extractExportErrorMessage(null, 'xlsx')).toBe('Lỗi khi xuất tệp XLSX');
  });
});
