export type AITokenUsage={promptTokens:number|null;responseTokens:number|null;totalTokens:number|null};
export function validAITokenUsage(value:unknown):value is AITokenUsage;
export function tokenUsageLabel(value:AITokenUsage):string;
