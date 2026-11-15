import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, MagnifyingGlass } from '@phosphor-icons/react';

export const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

export function FoodHeading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="fd-heading"><div><h1>{title}</h1><p>{description}</p></div>{children && <div className="fd-heading-actions">{children}</div>}</div>;
}
export function FoodMetric({ icon, label, value, change, down = false, detail }: { icon: ReactNode; label: string; value: string; change?: string; down?: boolean; detail?: ReactNode }) {
  return <Card className="fd-metric"><div className="fd-metric-icon">{icon}</div><div className="fd-metric-content"><span>{label}</span><strong>{value}</strong>{change && <small className={down ? 'is-down' : ''}>{down ? <ArrowDown/> : <ArrowUp/>} {change}</small>}{detail}</div></Card>;
}
export function FoodSearch({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <Label className="fd-search"><MagnifyingGlass size={19}/><span className="fd-sr">{placeholder}</span><Input value={value} placeholder={placeholder} onChange={event => onChange(event.target.value)}/></Label>;
}
