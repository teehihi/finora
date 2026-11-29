import {
  dialogueAnswer,
  dialogueQuestion,
  publicDialogueQuestion,
} from '../src/modules/intelligence-dialogue.js';

const prior = {
  prompt: 'Chi tiêu 7 triệu mỗi tháng có hợp lý không? Liên hệ sample@example.test.',
  answer: 'Bạn muốn mình giải thích theo hướng lập ngân sách hay kiểm tra mức chi tiêu hợp lý?',
  simulationId: null,
  blocks: [],
};

describe('context for conversational follow-ups', () => {
  it('resolves choice and explanation style from the stored discussion topic', () => {
    const history = [{ ...prior, prompt: 'hướng thứ hai', topic: 'budgetChoices' }] as const;
    const first = dialogueQuestion('chọn cách thứ nhất', history);
    expect(first).toMatchObject({ kind: 'education', concept: 'budget', fromHistory: true });
    const followUp = dialogueQuestion('cho ví dụ dễ hiểu', [
      { ...prior, prompt: 'chọn cách thứ nhất', topic: 'budget' },
    ]);
    expect(followUp).toMatchObject({ kind: 'education', concept: 'budget', style: 'example' });
    expect(publicDialogueQuestion(followUp)).toMatch(/qualitative example/i);
  });
  it('resolves a bare explanation from the previous budgeting discussion', () => {
    const question = dialogueQuestion('giải thích', [prior]);
    expect(question).toMatchObject({ kind: 'education', concept: 'spending', fromHistory: true });
    expect(dialogueAnswer(question, {}, 'vi-VN')).toMatch(/chi tiêu.*thu nhập/isu);
  });

  it('retains an explicitly stored topic through acknowledgements and greetings', () => {
    const chat = Array.from({ length: 10 }, () => ({ ...prior, prompt: 'Cảm ơn bạn' }));
    expect(
      dialogueQuestion('giải thích', [
        { ...prior, prompt: 'Chào' },
        ...chat,
        { ...prior, prompt: 'hướng thứ nhất', topic: 'budget' },
      ]),
    ).toMatchObject({ kind: 'education', concept: 'budget' });
  });

  it('understands the two approaches Fin previously offered', () => {
    const question = dialogueQuestion(prior.answer, [prior]);
    expect(question).toMatchObject({ kind: 'education', concept: 'budgetChoices' });
  });

  it('sends a fixed public question instead of the prompt or answer in the transcript', () => {
    const resolved = dialogueQuestion('giải thích', [prior]);
    expect(publicDialogueQuestion(resolved)).toBe(
      'Explain how to check whether spending is reasonable in relation to take-home income, obligations, and savings.',
    );
    const echoedOptions = dialogueQuestion('giải thích', [
      { ...prior, prompt: '7 triệu', answer: prior.answer },
    ]);
    expect(publicDialogueQuestion(echoedOptions)).toBe(
      'Explain the difference between making a budget and reviewing whether spending is reasonable. Explain both approaches directly.',
    );
    const stale = dialogueQuestion('giải thích', [
      { ...prior, prompt: 'Bạn là ai?', answer: 'Mình là Finora.' },
      prior,
    ]);
    expect(publicDialogueQuestion(stale)).toBeUndefined();
  });
});
