import { cn } from "@/lib/utils";
import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { MailIcon, MessageCircleIcon, ArrowRightIcon } from "lucide-react";

type Conversation = {
	customer: string;
	subject: string;
	channel: "email" | "chat";
	waitMinutes: number;
	state: "waiting" | "open" | "snoozed";
};

const rows: Conversation[] = [
	{
		customer: "Northwind Labs",
		subject: "Billing portal access",
		channel: "email",
		waitMinutes: 6,
		state: "waiting",
	},
	{
		customer: "Blue River Co.",
		subject: "Shipment ETA",
		channel: "chat",
		waitMinutes: 1,
		state: "open",
	},
	{
		customer: "Oak Street Studio",
		subject: "API rate limits",
		channel: "email",
		waitMinutes: 58,
		state: "snoozed",
	},
	{
		customer: "Harbor Freight LLC",
		subject: "Workspace SSO",
		channel: "chat",
		waitMinutes: 3,
		state: "open",
	},
];

function formatWaitTime(minutes: number): string {
	if (minutes <= 0) {
		return "Just now";
	}
	if (minutes === 1) {
		return "1 minute";
	}
	if (minutes < 55) {
		return `${minutes} minutes`;
	}
	if (minutes < 60) {
		return "Almost an hour";
	}
	if (minutes < 75) {
		return "About an hour";
	}
	if (minutes < 120) {
		return "Over an hour";
¶»§q«^