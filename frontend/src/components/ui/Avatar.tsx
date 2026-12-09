export interface AvatarProps {
  name: string
  large?: boolean
}

export function Avatar({ name, large = false }: AvatarProps) {
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return <span className={`avatar ${large ? 'avatar-large' : ''}`}>{initials}</span>
}
