"use client";

import { cn } from "@/lib/utils";
import { type ComponentProps, useId, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
	formatChartAxisTick,
	formatChartTooltipDate,
	parseIsoCalendarDate,
} from "@/components/formater";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "@/components/ui/chart";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Delta, DeltaIcon, DeltaValue } from "@/components/delta";

type PeriodDays = 7 | 30 | 60;

type VolumeRow = {
	date: string;
	conversations: number;
};

/**
 * Demo data.
 */
const chartData: VolumeRow[] = [
	{ date: "2026-02-18", conversations: 162 },
	{ date: "2026-02-19", conversations: 162 },
	{ date: "2026-02-20", conversations: 162 },
	{ date: "2026-02-21", conversations: 162 },
	{ date: "2026-02-22", conversations: 162 },
	{ date: "2026-02-23", conversations: 162 },
	{ date: "2026-02-24", conversations: 161 },
	{ date: "2026-02-25", conversations: 161 },
	{ date: "2026-02-26", conversations: 160 },
	{ date: "2026-02-27", conversations: 160 },
	{ date: "2026-02-28", conversations: 159 },
	{ date: "2026-03-01", conversations: 158 },
	{ date: "2026-03-02", conversations: 158 },
	{ date: "2026-03-03", conversations: 157 },
	{ date: "2026-03-04"¶»§q«^