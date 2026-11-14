import type {FoodCompany} from './food-company-access.mjs';
export class AgentWorkflowError extends Error{readonly status:number;readonly code:string;constructor(status:number,code?:string);}
export type WorkflowKind='low_stock'|'table_attention';
export type AgentWorkflow={id:string;kind:WorkflowKind;intervalMinutes:15|60|240|1440;enabled:boolean;nextRunAt:string|null;lastRunAt:string|null};
export type AgentWorkflowRun={id:string;kind:WorkflowKind;count:number;evaluatedAt:string};
export type AgentWorkflowState={workflows:AgentWorkflow[];runs:AgentWorkflowRun[]};
export const WORKFLOW_KINDS:readonly WorkflowKind[];
export const WORKFLOW_INTERVALS:readonly number[];
export function validWorkflowState(value:unknown):boolean;
export function getAgentWorkflows(fetcher:typeof fetch,company:FoodCompany,branch:string,signal?:AbortSignal):Promise<AgentWorkflowState>;
export function saveAgentWorkflow(fetcher:typeof fetch,company:FoodCompany,branch:string,config:{kind:WorkflowKind;intervalMinutes:number;enabled:boolean},signal?:AbortSignal):Promise<AgentWorkflow>;
