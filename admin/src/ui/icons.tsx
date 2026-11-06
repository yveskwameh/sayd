import { HugeiconsIcon } from '@hugeicons/react'
import {
  Analytics01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Cancel01Icon,
  Crown02Icon,
  Home01Icon,
  Laptop,
  Logout01Icon,
  Mail01Icon,
  Money03Icon,
  Moon02Icon,
  MoreHorizontalIcon,
  Search01Icon,
  ServerStack01Icon,
  SparklesIcon,
  Sun03Icon,
  UserGroupIcon,
  UserIcon,
  UserAdd01Icon,
  Copy01Icon,
  Delete02Icon,
  MailSend01Icon,
  UserSettings01Icon,
  Tag01Icon,
  Clock01Icon,
  PlusSignIcon,
} from '@hugeicons/core-free-icons'

// Every icon in the dashboard comes from Hugeicons, the same set as the Mac app and the website.
const ICONS = {
  home: Home01Icon,
  users: UserGroupIcon,
  money: Money03Icon,
  usage: Analytics01Icon,
  infra: ServerStack01Icon,
  mail: Mail01Icon,
  star: Crown02Icon,
  more: MoreHorizontalIcon,
  search: Search01Icon,
  spark: SparklesIcon,
  x: Cancel01Icon,
  sun: Sun03Icon,
  moon: Moon02Icon,
  back: ArrowLeft01Icon,
  next: ArrowRight01Icon,
  laptop: Laptop,
  logout: Logout01Icon,
  user: UserIcon,
  team: UserSettings01Icon,
  invite: UserAdd01Icon,
  copy: Copy01Icon,
  trash: Delete02Icon,
  send: MailSend01Icon,
  tag: Tag01Icon,
  clock: Clock01Icon,
  plus: PlusSignIcon,
}

export type IconName = keyof typeof ICONS

export function Icon({ name, size = 18, strokeWidth = 1.6 }: { name: IconName; size?: number; strokeWidth?: number }) {
  return <HugeiconsIcon icon={ICONS[name]} size={size} strokeWidth={strokeWidth} color="currentColor" aria-hidden />
}
