/** Whether the weather is drawn: the player's own choice, kept by the browser. */
export type WeatherSetting = 'on' | 'off';

/** Where the browser keeps the choice. */
export const WEATHER_LS_KEY = 'crow_archer_weather_v1';

/** The choice in a save. Weather is on until it is turned off, and a save that says anything else is no save. */
export const weatherFrom = (saved: string | null): WeatherSetting => (saved === 'off' ? 'off' : 'on');

/** The other choice. */
export const otherWeather = (now: WeatherSetting): WeatherSetting => (now === 'on' ? 'off' : 'on');
