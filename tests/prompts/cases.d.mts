export interface PromptCase {
  id: number
  prompt: string
  expect: string
  intent: 'build' | 'modify'
  /** build 用例的主组件；组合指令另见 widgets。 */
  widget?: string
  /** build 用例需要同时命中的组件（组合指令）。 */
  widgets?: string[]
  /** build 用例命中其中之一即可（语义允许的等价组件）。 */
  anyOf?: string[]
  /** modify 用例必须发生变化的字段。 */
  field?: string
}

export const PROMPTS: PromptCase[]
