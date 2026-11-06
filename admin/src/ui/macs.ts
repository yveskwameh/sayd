// Apple's model identifiers (what the app sends) as names people know. Unknown ones show as sent.
const MACS: Record<string, string> = {
  'MacBookAir10,1': 'MacBook Air (M1)',
  'MacBookPro17,1': 'MacBook Pro 13" (M1)',
  'Macmini9,1': 'Mac mini (M1)',
  'iMac21,1': 'iMac (M1)',
  'iMac21,2': 'iMac (M1)',
  'MacBookPro18,1': 'MacBook Pro 16" (M1 Pro)',
  'MacBookPro18,2': 'MacBook Pro 16" (M1 Max)',
  'MacBookPro18,3': 'MacBook Pro 14" (M1 Pro)',
  'MacBookPro18,4': 'MacBook Pro 14" (M1 Max)',
  'Mac13,1': 'Mac Studio (M1 Max)',
  'Mac13,2': 'Mac Studio (M1 Ultra)',
  'Mac14,2': 'MacBook Air (M2)',
  'Mac14,15': 'MacBook Air 15" (M2)',
  'Mac14,7': 'MacBook Pro 13" (M2)',
  'Mac14,3': 'Mac mini (M2)',
  'Mac14,12': 'Mac mini (M2 Pro)',
  'Mac14,5': 'MacBook Pro 14" (M2 Max)',
  'Mac14,9': 'MacBook Pro 14" (M2 Pro)',
  'Mac14,6': 'MacBook Pro 16" (M2 Max)',
  'Mac14,10': 'MacBook Pro 16" (M2 Pro)',
  'Mac14,13': 'Mac Studio (M2 Max)',
  'Mac14,14': 'Mac Studio (M2 Ultra)',
  'Mac14,8': 'Mac Pro (M2 Ultra)',
  'Mac15,3': 'MacBook Pro 14" (M3)',
  'Mac15,4': 'iMac (M3)',
  'Mac15,5': 'iMac (M3)',
  'Mac15,6': 'MacBook Pro 14" (M3 Pro)',
  'Mac15,8': 'MacBook Pro 14" (M3 Max)',
  'Mac15,10': 'MacBook Pro 14" (M3 Max)',
  'Mac15,7': 'MacBook Pro 16" (M3 Pro)',
  'Mac15,9': 'MacBook Pro 16" (M3 Max)',
  'Mac15,11': 'MacBook Pro 16" (M3 Max)',
  'Mac15,12': 'MacBook Air 13" (M3)',
  'Mac15,13': 'MacBook Air 15" (M3)',
  'Mac16,1': 'MacBook Pro 14" (M4)',
  'Mac16,6': 'MacBook Pro 14" (M4 Max)',
  'Mac16,8': 'MacBook Pro 14" (M4 Pro)',
  'Mac16,5': 'MacBook Pro 16" (M4 Max)',
  'Mac16,7': 'MacBook Pro 16" (M4 Pro)',
  'Mac16,2': 'iMac (M4)',
  'Mac16,3': 'iMac (M4)',
  'Mac16,10': 'Mac mini (M4)',
  'Mac16,11': 'Mac mini (M4 Pro)',
  'Mac16,12': 'MacBook Air 13" (M4)',
  'Mac16,13': 'MacBook Air 15" (M4)',
  'Mac16,9': 'Mac Studio (M4 Max)',
}

/** "Mac14,2, macOS 26.1" becomes { name: "MacBook Air (M2)", os: "macOS 26.1" }. */
export function macName(device: string): { name: string; os: string | null } {
  const [model, ...rest] = device.split(',').length > 2 ? splitModel(device) : [device]
  return { name: MACS[model.trim()] ?? model.trim(), os: rest.join(',').trim() || null }
}

// The model id itself has a comma ("Mac14,2"), so split at the comma before " macOS".
function splitModel(device: string): string[] {
  const i = device.indexOf(', macOS')
  return i === -1 ? [device] : [device.slice(0, i), device.slice(i + 2)]
}
