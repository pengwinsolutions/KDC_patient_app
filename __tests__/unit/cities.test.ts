import { cityOf, cityOptions, OTHER_CITY, placeFields, stateOfCity, STATES } from '../../src/domain/cities'

describe('registration location: state, then city', () => {
  it('lists every state and union territory, Telangana and Andhra Pradesh first', () => {
    expect(STATES).toHaveLength(36)
    expect(STATES.slice(0, 2)).toEqual(['Telangana', 'Andhra Pradesh'])
    expect(new Set(STATES).size).toBe(36)
  })

  it('offers only the chosen state’s cities, then "Other city"; none before a state', () => {
    expect(cityOptions('')).toEqual([])
    expect(cityOptions('Telangana')).toContain('Warangal')
    expect(cityOptions('Telangana')).not.toContain('Vijayawada')
    expect(cityOptions('Karnataka').at(-1)).toBe(OTHER_CITY)
  })

  it('fills the form from a saved place, finding the state of a listed city saved without one', () => {
    expect(placeFields('Telangana', 'Hyderabad')).toEqual({ state: 'Telangana', city: 'Hyderabad', cityOther: '' })
    expect(placeFields('', 'Vijayawada')).toEqual({ state: 'Andhra Pradesh', city: 'Vijayawada', cityOther: '' })
    expect(placeFields('Telangana', 'Jangaon')).toEqual({ state: 'Telangana', city: OTHER_CITY, cityOther: 'Jangaon' })
    expect(placeFields(undefined, 'Jangaon')).toEqual({ state: '', city: OTHER_CITY, cityOther: 'Jangaon' })
    expect(placeFields(undefined, '')).toEqual({ state: '', city: '', cityOther: '' })
    expect(stateOfCity('bengaluru')).toBe('Karnataka')
  })

  it('saves the typed name for "Other city"', () => {
    expect(cityOf({ city: 'Warangal', cityOther: '' })).toBe('Warangal')
    expect(cityOf({ city: OTHER_CITY, cityOther: ' Jangaon ' })).toBe('Jangaon')
  })
})
