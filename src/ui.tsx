import { render } from '@create-figma-plugin/ui'
// After the library so its base styles are overridden by ours.
import '!./ui/tokens.css'

import { App } from './ui/App'

export default render(App)
