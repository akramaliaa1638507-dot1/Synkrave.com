import {
  BookOpen,
  Briefcase,
  Calendar,
  ChartColumn,
  Cpu,
  CreditCard,
  DollarSign,
  Globe,
  Heart,
  House,
  Key,
  LayoutTemplate,
  Package,
  PenLine,
  Repeat,
  ShoppingBag,
  ShoppingCart,
  Truck,
  type LucideIcon,
} from "lucide-react";

/** The server sends Feather icon names. These are the ones the templates use today. */
const ICONS = new Map<string, LucideIcon>([
  ["globe", Globe],
  ["repeat", Repeat],
  ["cpu", Cpu],
  ["truck", Truck],
  ["shopping-cart", ShoppingCart],
  ["shopping-bag", ShoppingBag],
  ["package", Package],
  ["key", Key],
  ["home", House],
  ["heart", Heart],
  ["edit-3", PenLine],
  ["dollar-sign", DollarSign],
  ["credit-card", CreditCard],
  ["calendar", Calendar],
  ["briefcase", Briefcase],
  ["book-open", BookOpen],
  ["bar-chart-2", ChartColumn],
]);

/** An unknown name still draws a neutral icon, so a new server icon never breaks the screen. */
export function TemplateIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS.get(name) ?? LayoutTemplate;
  return <Icon aria-hidden="true" className={className} />;
}
