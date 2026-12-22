import {
  BookOpen,
  Briefcase,
  Calendar,
  ChartColumn,
  CheckSquare,
  Mail,
  MessageCircle,
  Scissors,
  Ticket,
  Cpu,
  CreditCard,
  DollarSign,
  Globe,
  Heart,
  House,
  Key,
  Layers,
  LayoutTemplate,
  Monitor,
  Package,
  PenLine,
  Repeat,
  Smartphone,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Users,
} from "lucide-react";

/**
 * The server sends Feather icon names. These are the ones the templates use today. Each case
 * names its icon directly (no icon picked from a map into a variable), because React's lint rule
 * react-hooks/static-components rejects a component chosen that way during render.
 * An unknown name still draws a neutral icon, so a new server icon never breaks the screen.
 */
export function TemplateIcon({ name, className }: { name: string; className?: string }) {
  switch (name) {
    case "globe":
      return <Globe aria-hidden="true" className={className} />;
    case "repeat":
      return <Repeat aria-hidden="true" className={className} />;
    case "cpu":
      return <Cpu aria-hidden="true" className={className} />;
    case "smartphone":
      return <Smartphone aria-hidden="true" className={className} />;
    case "layers":
      return <Layers aria-hidden="true" className={className} />;
    case "truck":
      return <Truck aria-hidden="true" className={className} />;
    case "shopping-cart":
      return <ShoppingCart aria-hidden="true" className={className} />;
    case "shopping-bag":
      return <ShoppingBag aria-hidden="true" className={className} />;
    case "package":
      return <Package aria-hidden="true" className={className} />;
    case "key":
      return <Key aria-hidden="true" className={className} />;
    case "home":
      return <House aria-hidden="true" className={className} />;
    case "heart":
      return <Heart aria-hidden="true" className={className} />;
    case "edit-3":
      return <PenLine aria-hidden="true" className={className} />;
    case "dollar-sign":
      return <DollarSign aria-hidden="true" className={className} />;
    case "credit-card":
      return <CreditCard aria-hidden="true" className={className} />;
    case "calendar":
      return <Calendar aria-hidden="true" className={className} />;
    case "briefcase":
      return <Briefcase aria-hidden="true" className={className} />;
    case "book-open":
      return <BookOpen aria-hidden="true" className={className} />;
    case "bar-chart-2":
      return <ChartColumn aria-hidden="true" className={className} />;
    case "monitor":
      return <Monitor aria-hidden="true" className={className} />;
    case "users":
      return <Users aria-hidden="true" className={className} />;
    case "scissors":
      return <Scissors aria-hidden="true" className={className} />;
    case "mail":
      return <Mail aria-hidden="true" className={className} />;
    case "message-circle":
      return <MessageCircle aria-hidden="true" className={className} />;
    case "check-square":
      return <CheckSquare aria-hidden="true" className={className} />;
    case "ticket":
      return <Ticket aria-hidden="true" className={className} />;
    default:
      return <LayoutTemplate aria-hidden="true" className={className} />;
  }
}
