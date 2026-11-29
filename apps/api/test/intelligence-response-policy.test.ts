import {
  assistantInstructions,
  localGeneralFallback,
} from '../src/modules/intelligence-response-policy.js';

describe('assistant response policy', () => {
  it('sets an explicit Finora scope and requires a polite refusal outside it', () => {
    const instructions = assistantInstructions('vi-VN');
    expect(instructions).toContain('loans, interest, fees');
    expect(instructions).toContain('not designed to answer');
    expect(instructions).toContain('Requests for coding, travel planning');
    expect(instructions).toContain('Do not substitute a generic Finora FAQ');
  });

  it('refuses unrelated requests locally when no model answer is available', () => {
    expect(localGeneralFallback('Viết giúp tôi một bài thơ về con chó.', 'vi-VN')).toContain(
      'chưa được thiết kế để tư vấn chủ đề này',
    );
  });

  it('does not label an in-scope question as unrelated', () => {
    expect(localGeneralFallback('APR nghĩa là gì?', 'vi-VN')).toContain(
      'chưa có câu trả lời đủ tin cậy',
    );
  });

  it('identifies Finora without presenting an unrelated finance FAQ', () => {
    expect(localGeneralFallback('Bạn là AI bên nào?', 'vi-VN')).toContain('Mình là Finora AI');
    expect(localGeneralFallback('Bạn là AI bên nào?', 'vi-VN')).not.toContain(
      'Lãi trên dư nợ giảm dần',
    );
  });
});
