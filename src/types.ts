export type TemperatureUnit = "F" | "C";

export type WeatherMode = "live" | "custom";

export type SeasonTag = "spring" | "summer" | "autumn" | "winter";

export type WeatherCategory =
  | "clear-day"
  | "clear-night"
  | "partly-cloudy-day"
  | "partly-cloudy-night"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "snow"
  | "thunderstorm";

export interface CustomConditionsInput {
  temperatureF: number;
  feelsLikeF: number;
  highF: number;
  lowF: number;
  humidityPercent: number;
  windSpeedMph: number;
  windDirectionDeg: number;
  cloudCoverPercent: number;
  precipitationInches: number;
  weatherCode: number;
  isDay: boolean;
}

export interface ConditionPreset {
  id: string;
  name: string;
  builtIn: boolean;
  season?: SeasonTag;
  conditions: CustomConditionsInput;
}

export interface WeatherLocation {
  zip: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
}

export interface CurrentConditions {
  temperatureF: number;
  feelsLikeF: number;
  highF: number | null;
  lowF: number | null;
  humidityPercent: number;
  windSpeedMph: number;
  windDirectionDeg: number;
  windCompass: string;
  cloudCoverPercent: number;
  precipitationInches: number;
  weatherCode: number;
  conditionLabel: string;
  category: WeatherCategory;
  isDay: boolean;
  observedAt: string;
  timezone: string;
  timezoneAbbreviation: string;
}

export interface WeatherData {
  location: WeatherLocation;
  current: CurrentConditions;
  fetchedAt: string;
}

export type WeatherResult =
  | { ok: true; data: WeatherData }
  | { ok: false; error: string };

export interface SnowglobeApi {
  getWeatherByZip: (zip: string) => Promise<WeatherResult>;
}

declare global {
  interface Window {
    snowglobe: SnowglobeApi;
  }
}
