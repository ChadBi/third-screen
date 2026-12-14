export interface PromptCase {
  id: number
  prompt: string
  expect: string
  intent: 'build' | 'modify'
  widget?: string
}

export const PROMPTS: PromptCase[]
