import { guides } from '../public-site'
import { label, type Pack } from '../../web/shop'

const details = [
  {
    photo: 'handi',
    alt: 'Biryani in a copper handi with saffron and crisp onions',
    goal: 'Long, separate grains',
    reason: 'Firm grains keep their shape through a second cook under steam.',
    mistake: 'Fully cooking the rice before layering can leave the bottom layer soft.',
  },
  {
    photo: 'pulao',
    alt: 'Pulao with whole spices in a brass pan',
    goal: 'Fragrance in every spoonful',
    reason: 'Aromatic rice takes up the stock while keeping its own fragrance.',
    mistake: 'Lifting the lid repeatedly lets the steam escape.',
  },
  {
    photo: 'everyday',
    alt: 'Rice and yellow dal on a white plate',
    goal: 'Fluffy rice for dal and curry',
    reason: 'An even texture gives every spoonful a little room for the curry.',
    mistake: 'Fluffing too early can break the hot grains.',
  },
  {
    photo: 'bowls',
    alt: 'Brown rice bowl with chicken, cucumber and pickled onions',
    goal: 'A firm bite under toppings',
    reason: 'A firmer grain holds up to dressing and the juices from fresh vegetables.',
    mistake: 'Using white rice timings for brown rice can leave the centre hard.',
  },
]
export const dishes = guides.map(([key, , tip], i) => ({
  ...details[i],
  key,
  name: label(key),
  tip:
    i === 3
      ? 'Check the pack for cooking time. Let any surface steam escape before adding fresh toppings.'
      : tip,
}))
export function dishOf(p: Pack) {
  return dishes.find((d) => d.key === p.dish)
}
export const forDish = (key: string) => '/shop?dish=' + encodeURIComponent(key)
export function suggestions(packs: Pack[], key: string) {
  return packs.filter((p) => p.dish === key).sort((a, b) => Number(b.available) - Number(a.available))
}
