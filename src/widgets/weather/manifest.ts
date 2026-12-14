import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const weatherManifest = defineWidget({
  id: 'weather',
  version: 1,
  title: '天气',
  category: 'data',
  roles: ['header', 'main', 'aside', 'footer'],
  sizes: ['sm', 'md', 'lg'],
  props: z
    .object({
      /** 空字符串表示未选城市，显示空态。 */
      cityId: z
        .string()
        .regex(/^[a-z0-9-]{1,32}$/, 'cityId 只能是小写 id')
        .or(z.literal(''))
        .default(''),
      days: z.enum(['1', '3']).default('3'),
      showForecast: z.boolean().default(true),
      showHumidity: z.boolean().default(true),
      showWind: z.boolean().default(false),
      showUpdated: z.boolean().default(false),
      refreshSec: z.number().int().min(300).max(3600).default(1800),
      emptyText: z.string().max(24).default('在控制端选择城市'),
    })
    .strict(),
  defaults: {
    cityId: '',
    days: '3',
    showForecast: true,
    showHumidity: true,
    showWind: false,
    showUpdated: false,
    refreshSec: 1800,
    emptyText: '在控制端选择城市',
  },
  data: ['weather'],
  actions: [],
  ai: {
    when: '用户想要天气角标或未来几天预报，且接受只按内置城市显示',
    examples: ['顶部显示北京天气', '玄关放今天天气', '工位角标显示温度'],
    propsHint:
      "cityId:内置城市 id（空=未选）；days:'1'|'3'；showForecast:boolean；showHumidity:boolean；showWind:boolean；showUpdated:boolean；refreshSec:300–3600；emptyText:≤24 字",
    avoid: ['不生成温度、天气数值或预报', '不读取定位、不猜城市；未选城市就空态'],
  },
  perf: { cost: 1, timers: 'custom' },
  empty: '在控制端选择城市',
  status: 'beta',
  since: '2.1',
})

export type WeatherProps = z.infer<typeof weatherManifest.props>
