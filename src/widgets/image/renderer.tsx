import { ImageWidget } from '../ImageWidget'
import type { BlockProps } from '../../renderer/types'

export default function ImageRenderer({ props }: BlockProps) {
  return <ImageWidget props={props} />
}
