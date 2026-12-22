// 只对群聊透传 QQ 支持的音频，文件名和 MIME 可能与实际数据不符。
export function groupAudioFormat(data: Uint8Array): 'wav' | 'mp3' | undefined
{
  const header = Buffer.from(data.buffer, data.byteOffset, Math.min(data.length, 12));
  if (header.toString('latin1', 0, 4) === 'RIFF' && header.toString('latin1', 8) === 'WAVE') return 'wav';
  if (header.toString('latin1', 0, 3) === 'ID3') return 'mp3';
  // MPEG Layer III，排除保留版本、非法码率与采样率。
  if (header.length >= 4 && header[0] === 0xff && (header[1] & 0xe6) === 0xe2
    && (header[1] & 0x18) !== 8 && (header[2] & 0xf0) !== 0xf0 && (header[2] & 12) !== 12) return 'mp3';
}
