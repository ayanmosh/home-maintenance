const CATEGORY_COLORS: Record<string, string> = {
  hvac: '#2f6e78',
  plumbing: '#315c7f',
  electrical: '#b5791a',
  exterior: '#5a6e3a',
  appliances: '#7c5373',
  safety: '#b83b28',
  'yard & garden': '#2f704c',
  general: '#7a756b',
}

export function getCategoryColor(category: string): string {
  return CATEGORY_COLORS[category.trim().toLowerCase()] ?? '#6d6961'
}
