"use client";

import { cn } from "@/lib/utils";
import { type ComponentProps, useState } from "react";
import {
	Avatar,
	AvatarFallback,
	AvatarImage,
} from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusIndicator } from "@/components/indicator";
import { EllipsisIcon, SendIcon, ListChecksIcon } from "lucide-react";

type Teammate = {
	id: string;
	name: string;
	status: "Online" | "Away";
	/** Conversations currently assigned to this teammate */
	open: number;
	image?: string;
};

const INITIAL_TEAMMATES: readonly Teammate[] = [
	{
		id: "amelia",
		name: "Amelia Park",
		status: "Online",
		open: 9,
		image: "https://avatar.vercel.sh/ameliapark",
	},
	{
		id: "noah",
		name: "Noah Ibarra",
		status: "Online",
		open: 7,
		image: "https://avatar.vercel.sh/noahi",
	},
	{
		id: "priya",
		name: "Priya Desai",
		status: "Away",
		open: 4,
		image: "https://avatar.vercel.sh/priyadesai",
	},
	{
		id: "marcus",
		name: "Marcus Chen",
		status: "Online",
		open: 11,
		image: "https://avatar.vercel.sh/marcuschen",
	},
	{
		id: "emily",
		name: "Emily Johnson",
		status: "Away",
		open: 2,
		image: "https://avatar.vercel.sh/emilyjohnson",
	},
];

function getInitials(n¶»§q«^