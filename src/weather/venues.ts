// Static home-venue coordinates and roof metadata for major outdoor sports leagues.
// Keeps weather lookups to a single HTTP call (zero geocoding round-trip) and lets fixed domes
// and default-closed retractable roofs report "Indoor dome" accurately without misleading outside
// rain/snow forecasts.
import { norm } from '../lib/names'

export type RoofType = 'outdoors' | 'dome' | 'retractable_open' | 'retractable_closed'

export interface Venue {
  readonly key: string
  readonly name: string
  readonly city: string
  readonly country: 'US' | 'INTL'
  readonly lat: number
  readonly lon: number
  readonly roof: RoofType
  readonly sport: string
  readonly aliases: readonly string[]
}

/** Sports always played indoors: skip weather entirely so cards stay clean. */
const INDOOR_SPORTS = new Set([
  'basketball',
  'ice_hockey',
  'esports',
  'darts',
  'mma',
  'boxing',
  'snooker',
  'table_tennis',
  'volleyball',
  'handball',
  'futsal',
])

export const isIndoorSport = (sport: string) => INDOOR_SPORTS.has(sport)

const v = (
  key: string,
  sport: string,
  name: string,
  city: string,
  country: 'US' | 'INTL',
  lat: number,
  lon: number,
  roof: RoofType,
  aliases: string[],
): Venue => ({ key, sport, name, city, country, lat, lon, roof, aliases })

export const VENUES: readonly Venue[] = [
  // ── NFL (all 32 teams) ───────────────────────────────────────────────────────
  v('nfl-buf', 'american_football', 'Highmark Stadium', 'Orchard Park, NY', 'US', 42.7738, -78.7868, 'outdoors', ['buffalo bills', 'bills']),
  v('nfl-mia', 'american_football', 'Hard Rock Stadium', 'Miami Gardens, FL', 'US', 25.9579, -80.2389, 'outdoors', ['miami dolphins', 'dolphins']),
  v('nfl-ne', 'american_football', 'Gillette Stadium', 'Foxborough, MA', 'US', 42.0909, -71.2643, 'outdoors', ['new england patriots', 'patriots']),
  v('nfl-nyj', 'american_football', 'MetLife Stadium', 'East Rutherford, NJ', 'US', 40.8128, -74.0742, 'outdoors', ['new york jets', 'ny jets', 'jets']),
  v('nfl-bal', 'american_football', 'M&T Bank Stadium', 'Baltimore, MD', 'US', 39.278, -76.6227, 'outdoors', ['baltimore ravens', 'ravens']),
  v('nfl-cin', 'american_football', 'Paycor Stadium', 'Cincinnati, OH', 'US', 39.0954, -84.516, 'outdoors', ['cincinnati bengals', 'bengals']),
  v('nfl-cle', 'american_football', 'Huntington Bank Field', 'Cleveland, OH', 'US', 41.5061, -81.6995, 'outdoors', ['cleveland browns', 'browns']),
  v('nfl-pit', 'american_football', 'Acrisure Stadium', 'Pittsburgh, PA', 'US', 40.4468, -80.0158, 'outdoors', ['pittsburgh steelers', 'steelers']),
  v('nfl-hou', 'american_football', 'NRG Stadium', 'Houston, TX', 'US', 29.6847, -95.4107, 'retractable_closed', ['houston texans', 'texans']),
  v('nfl-ind', 'american_football', 'Lucas Oil Stadium', 'Indianapolis, IN', 'US', 39.7601, -86.1639, 'retractable_closed', ['indianapolis colts', 'colts']),
  v('nfl-jax', 'american_football', 'EverBank Stadium', 'Jacksonville, FL', 'US', 30.3239, -81.6373, 'outdoors', ['jacksonville jaguars', 'jaguars']),
  v('nfl-ten', 'american_football', 'Nissan Stadium', 'Nashville, TN', 'US', 36.1665, -86.7713, 'outdoors', ['tennessee titans', 'titans']),
  v('nfl-den', 'american_football', 'Empower Field at Mile High', 'Denver, CO', 'US', 39.7439, -105.0201, 'outdoors', ['denver broncos', 'broncos']),
  v('nfl-kc', 'american_football', 'GEHA Field at Arrowhead Stadium', 'Kansas City, MO', 'US', 39.049, -94.4839, 'outdoors', ['kansas city chiefs', 'chiefs']),
  v('nfl-lv', 'american_football', 'Allegiant Stadium', 'Las Vegas, NV', 'US', 36.0908, -115.183, 'dome', ['las vegas raiders', 'raiders']),
  v('nfl-lac', 'american_football', 'SoFi Stadium', 'Inglewood, CA', 'US', 33.9534, -118.3387, 'dome', ['los angeles chargers', 'la chargers', 'chargers']),
  v('nfl-dal', 'american_football', 'AT&T Stadium', 'Arlington, TX', 'US', 32.7479, -97.0928, 'retractable_open', ['dallas cowboys', 'cowboys']),
  v('nfl-nyg', 'american_football', 'MetLife Stadium', 'East Rutherford, NJ', 'US', 40.8128, -74.0742, 'outdoors', ['new york giants', 'ny giants', 'giants']),
  v('nfl-phi', 'american_football', 'Lincoln Financial Field', 'Philadelphia, PA', 'US', 39.9008, -75.1675, 'outdoors', ['philadelphia eagles', 'eagles']),
  v('nfl-was', 'american_football', 'Northwest Stadium', 'Landover, MD', 'US', 38.9077, -76.8645, 'outdoors', ['washington commanders', 'commanders']),
  v('nfl-chi', 'american_football', 'Soldier Field', 'Chicago, IL', 'US', 41.8623, -87.6167, 'outdoors', ['chicago bears', 'bears']),
  v('nfl-det', 'american_football', 'Ford Field', 'Detroit, MI', 'US', 42.34, -83.0456, 'dome', ['detroit lions', 'lions']),
  v('nfl-gb', 'american_football', 'Lambeau Field', 'Green Bay, WI', 'US', 44.5013, -88.0622, 'outdoors', ['green bay packers', 'packers']),
  v('nfl-min', 'american_football', 'U.S. Bank Stadium', 'Minneapolis, MN', 'US', 44.9737, -93.2581, 'dome', ['minnesota vikings', 'vikings']),
  v('nfl-atl', 'american_football', 'Mercedes-Benz Stadium', 'Atlanta, GA', 'US', 33.7553, -84.4006, 'retractable_closed', ['atlanta falcons', 'falcons']),
  v('nfl-car', 'american_football', 'Bank of America Stadium', 'Charlotte, NC', 'US', 35.2258, -80.8528, 'outdoors', ['carolina panthers', 'panthers']),
  v('nfl-no', 'american_football', 'Caesars Superdome', 'New Orleans, LA', 'US', 29.9511, -90.0812, 'dome', ['new orleans saints', 'saints']),
  v('nfl-tb', 'american_football', 'Raymond James Stadium', 'Tampa, FL', 'US', 27.9759, -82.5033, 'outdoors', ['tampa bay buccaneers', 'buccaneers', 'bucs']),
  v('nfl-ari', 'american_football', 'State Farm Stadium', 'Glendale, AZ', 'US', 33.5276, -112.2626, 'retractable_closed', ['arizona cardinals', 'cardinals']),
  v('nfl-lar', 'american_football', 'SoFi Stadium', 'Inglewood, CA', 'US', 33.9534, -118.3387, 'dome', ['los angeles rams', 'la rams', 'rams']),
  v('nfl-sf', 'american_football', "Levi's Stadium", 'Santa Clara, CA', 'US', 37.4032, -121.9697, 'outdoors', ['san francisco 49ers', '49ers', 'niners']),
  v('nfl-sea', 'american_football', 'Lumen Field', 'Seattle, WA', 'US', 47.5952, -122.3316, 'outdoors', ['seattle seahawks', 'seahawks']),

  // ── Major NCAAF stadiums ─────────────────────────────────────────────────────
  v('ncaaf-cu', 'american_football', 'Folsom Field', 'Boulder, CO', 'US', 40.0095, -105.2669, 'outdoors', ['colorado buffaloes', 'colorado']),
  v('ncaaf-osu', 'american_football', 'Ohio Stadium', 'Columbus, OH', 'US', 40.0017, -83.0197, 'outdoors', ['ohio state buckeyes', 'ohio state']),
  v('ncaaf-um', 'american_football', 'Michigan Stadium', 'Ann Arbor, MI', 'US', 42.2658, -83.7487, 'outdoors', ['michigan wolverines', 'michigan']),
  v('ncaaf-ala', 'american_football', 'Bryant-Denny Stadium', 'Tuscaloosa, AL', 'US', 33.208, -87.5504, 'outdoors', ['alabama crimson tide', 'alabama']),
  v('ncaaf-uga', 'american_football', 'Sanford Stadium', 'Athens, GA', 'US', 33.9498, -83.3734, 'outdoors', ['georgia bulldogs', 'georgia']),
  v('ncaaf-tex', 'american_football', 'DKR-Texas Memorial Stadium', 'Austin, TX', 'US', 30.2837, -97.7326, 'outdoors', ['texas longhorns', 'texas']),
  v('ncaaf-ore', 'american_football', 'Autzen Stadium', 'Eugene, OR', 'US', 44.0582, -123.0685, 'outdoors', ['oregon ducks', 'oregon']),
  v('ncaaf-psu', 'american_football', 'Beaver Stadium', 'University Park, PA', 'US', 40.8122, -77.8561, 'outdoors', ['penn state nittany lions', 'penn state']),
  v('ncaaf-nd', 'american_football', 'Notre Dame Stadium', 'Notre Dame, IN', 'US', 41.6984, -86.2339, 'outdoors', ['notre dame fighting irish', 'notre dame']),
  v('ncaaf-lsu', 'american_football', 'Tiger Stadium', 'Baton Rouge, LA', 'US', 30.412, -91.1838, 'outdoors', ['lsu tigers', 'lsu']),
  v('ncaaf-uf', 'american_football', 'Ben Hill Griffin Stadium', 'Gainesville, FL', 'US', 29.65, -82.3486, 'outdoors', ['florida gators', 'florida']),
  v('ncaaf-tenn', 'american_football', 'Neyland Stadium', 'Knoxville, TN', 'US', 35.955, -83.925, 'outdoors', ['tennessee volunteers', 'tennessee']),
  v('ncaaf-clem', 'american_football', 'Memorial Stadium', 'Clemson, SC', 'US', 34.6787, -82.8432, 'outdoors', ['clemson tigers', 'clemson']),
  v('ncaaf-usc', 'american_football', 'LA Memorial Coliseum', 'Los Angeles, CA', 'US', 34.0141, -118.2879, 'outdoors', ['usc trojans', 'usc', 'southern california']),
  v('ncaaf-ou', 'american_football', 'Gaylord Family Oklahoma Memorial Stadium', 'Norman, OK', 'US', 35.2059, -97.4423, 'outdoors', ['oklahoma sooners', 'oklahoma']),
  v('ncaaf-tamu', 'american_football', 'Kyle Field', 'College Station, TX', 'US', 30.6102, -96.3398, 'outdoors', ['texas a&m aggies', 'texas am', 'texas a&m']),
  v('ncaaf-mia', 'american_football', 'Hard Rock Stadium', 'Miami Gardens, FL', 'US', 25.9579, -80.2389, 'outdoors', ['miami hurricanes', 'miami fl']),
  v('ncaaf-fsu', 'american_football', 'Doak Campbell Stadium', 'Tallahassee, FL', 'US', 30.4381, -84.3045, 'outdoors', ['florida state seminoles', 'florida state']),
  v('ncaaf-aub', 'american_football', 'Jordan-Hare Stadium', 'Auburn, AL', 'US', 32.6023, -85.489, 'outdoors', ['auburn tigers', 'auburn']),
  v('ncaaf-ole', 'american_football', 'Vaught-Hemingway Stadium', 'Oxford, MS', 'US', 34.3619, -89.5342, 'outdoors', ['ole miss rebels', 'ole miss', 'mississippi']),
  v('ncaaf-uw', 'american_football', 'Husky Stadium', 'Seattle, WA', 'US', 47.6503, -122.3016, 'outdoors', ['washington huskies', 'washington']),
  v('ncaaf-utah', 'american_football', 'Rice-Eccles Stadium', 'Salt Lake City, UT', 'US', 40.76, -111.8489, 'outdoors', ['utah utes', 'utah']),
  v('ncaaf-byu', 'american_football', 'LaVell Edwards Stadium', 'Provo, UT', 'US', 40.2575, -111.6545, 'outdoors', ['byu cougars', 'byu']),
  v('ncaaf-iowa', 'american_football', 'Kinnick Stadium', 'Iowa City, IA', 'US', 41.6586, -91.5511, 'outdoors', ['iowa hawkeyes', 'iowa']),
  v('ncaaf-wis', 'american_football', 'Camp Randall Stadium', 'Madison, WI', 'US', 43.07, -89.4128, 'outdoors', ['wisconsin badgers', 'wisconsin']),
  v('ncaaf-neb', 'american_football', 'Memorial Stadium', 'Lincoln, NE', 'US', 40.8206, -96.7056, 'outdoors', ['nebraska cornhuskers', 'nebraska']),
  v('ncaaf-ksu', 'american_football', 'Bill Snyder Family Stadium', 'Manhattan, KS', 'US', 39.202, -96.5939, 'outdoors', ['kansas state wildcats', 'kansas state']),
  v('ncaaf-asu', 'american_football', 'Mountain America Stadium', 'Tempe, AZ', 'US', 33.4264, -111.9325, 'outdoors', ['arizona state sun devils', 'arizona state']),
  v('ncaaf-ind', 'american_football', 'Memorial Stadium', 'Bloomington, IN', 'US', 39.1809, -86.5256, 'outdoors', ['indiana hoosiers', 'indiana']),
  v('ncaaf-smu', 'american_football', 'Gerald J. Ford Stadium', 'Dallas, TX', 'US', 32.8371, -96.7829, 'outdoors', ['smu mustangs', 'smu']),
  v('ncaaf-bsu', 'american_football', 'Albertsons Stadium', 'Boise, ID', 'US', 43.6029, -116.1959, 'outdoors', ['boise state broncos', 'boise state']),
  v('ncaaf-sc', 'american_football', 'Williams-Brice Stadium', 'Columbia, SC', 'US', 33.973, -81.0192, 'outdoors', ['south carolina gamecocks', 'south carolina']),
  v('ncaaf-mizz', 'american_football', 'Faurot Field', 'Columbia, MO', 'US', 38.9358, -92.3332, 'outdoors', ['missouri tigers', 'missouri']),
  v('ncaaf-unc', 'american_football', 'Kenan Memorial Stadium', 'Chapel Hill, NC', 'US', 35.9069, -79.0479, 'outdoors', ['north carolina tar heels', 'north carolina']),
  v('ncaaf-vt', 'american_football', 'Lane Stadium', 'Blacksburg, VA', 'US', 37.22, -80.4181, 'outdoors', ['virginia tech hokies', 'virginia tech']),
  v('ncaaf-pitt', 'american_football', 'Acrisure Stadium', 'Pittsburgh, PA', 'US', 40.4468, -80.0158, 'outdoors', ['pittsburgh panthers', 'pitt']),
  v('ncaaf-csu', 'american_football', 'Canvas Stadium', 'Fort Collins, CO', 'US', 40.57, -105.0884, 'outdoors', ['colorado state rams', 'colorado state']),
  v('ncaaf-af', 'american_football', 'Falcon Stadium', 'Colorado Springs, CO', 'US', 38.9969, -104.8436, 'outdoors', ['air force falcons', 'air force']),

  // ── MLB (all 30 teams) ───────────────────────────────────────────────────────
  v('mlb-ari', 'baseball', 'Chase Field', 'Phoenix, AZ', 'US', 33.4455, -112.0667, 'retractable_closed', ['arizona diamondbacks', 'diamondbacks', 'd-backs']),
  v('mlb-atl', 'baseball', 'Truist Park', 'Atlanta, GA', 'US', 33.8908, -84.4678, 'outdoors', ['atlanta braves', 'braves']),
  v('mlb-bal', 'baseball', 'Oriole Park at Camden Yards', 'Baltimore, MD', 'US', 39.2839, -76.6217, 'outdoors', ['baltimore orioles', 'orioles']),
  v('mlb-bos', 'baseball', 'Fenway Park', 'Boston, MA', 'US', 42.3467, -71.0972, 'outdoors', ['boston red sox', 'red sox']),
  v('mlb-chc', 'baseball', 'Wrigley Field', 'Chicago, IL', 'US', 41.9484, -87.6553, 'outdoors', ['chicago cubs', 'cubs']),
  v('mlb-cws', 'baseball', 'Rate Field', 'Chicago, IL', 'US', 41.8299, -87.6338, 'outdoors', ['chicago white sox', 'white sox']),
  v('mlb-cin', 'baseball', 'Great American Ball Park', 'Cincinnati, OH', 'US', 39.0974, -84.5082, 'outdoors', ['cincinnati reds', 'reds']),
  v('mlb-cle', 'baseball', 'Progressive Field', 'Cleveland, OH', 'US', 41.4962, -81.6852, 'outdoors', ['cleveland guardians', 'guardians']),
  v('mlb-col', 'baseball', 'Coors Field', 'Denver, CO', 'US', 39.7559, -104.9942, 'outdoors', ['colorado rockies', 'rockies']),
  v('mlb-det', 'baseball', 'Comerica Park', 'Detroit, MI', 'US', 42.339, -83.0485, 'outdoors', ['detroit tigers', 'tigers']),
  v('mlb-hou', 'baseball', 'Daikin Park', 'Houston, TX', 'US', 29.7573, -95.3555, 'retractable_closed', ['houston astros', 'astros']),
  v('mlb-kc', 'baseball', 'Kauffman Stadium', 'Kansas City, MO', 'US', 39.0517, -94.4803, 'outdoors', ['kansas city royals', 'royals']),
  v('mlb-laa', 'baseball', 'Angel Stadium', 'Anaheim, CA', 'US', 33.8003, -117.8827, 'outdoors', ['los angeles angels', 'la angels', 'angels']),
  v('mlb-lad', 'baseball', 'Dodger Stadium', 'Los Angeles, CA', 'US', 34.0739, -118.24, 'outdoors', ['los angeles dodgers', 'la dodgers', 'dodgers']),
  v('mlb-mia', 'baseball', 'loanDepot park', 'Miami, FL', 'US', 25.7781, -80.2197, 'retractable_closed', ['miami marlins', 'marlins']),
  v('mlb-mil', 'baseball', 'American Family Field', 'Milwaukee, WI', 'US', 43.028, -87.9712, 'retractable_closed', ['milwaukee brewers', 'brewers']),
  v('mlb-min', 'baseball', 'Target Field', 'Minneapolis, MN', 'US', 44.9817, -93.2776, 'outdoors', ['minnesota twins', 'twins']),
  v('mlb-nym', 'baseball', 'Citi Field', 'Queens, NY', 'US', 40.7571, -73.8458, 'outdoors', ['new york mets', 'ny mets', 'mets']),
  v('mlb-nyy', 'baseball', 'Yankee Stadium', 'Bronx, NY', 'US', 40.8296, -73.9262, 'outdoors', ['new york yankees', 'ny yankees', 'yankees']),
  v('mlb-ath', 'baseball', 'Sutter Health Park', 'West Sacramento, CA', 'US', 38.5804, -121.5138, 'outdoors', ['athletics', 'oakland athletics', 'sacramento athletics']),
  v('mlb-phi', 'baseball', 'Citizens Bank Park', 'Philadelphia, PA', 'US', 39.9061, -75.1665, 'outdoors', ['philadelphia phillies', 'phillies']),
  v('mlb-pit', 'baseball', 'PNC Park', 'Pittsburgh, PA', 'US', 40.4469, -80.0057, 'outdoors', ['pittsburgh pirates', 'pirates']),
  v('mlb-sd', 'baseball', 'Petco Park', 'San Diego, CA', 'US', 32.7076, -117.157, 'outdoors', ['san diego padres', 'padres']),
  v('mlb-sf', 'baseball', 'Oracle Park', 'San Francisco, CA', 'US', 37.7786, -122.3893, 'outdoors', ['san francisco giants', 'sf giants', 'giants']),
  v('mlb-sea', 'baseball', 'T-Mobile Park', 'Seattle, WA', 'US', 47.5914, -122.3325, 'retractable_open', ['seattle mariners', 'mariners']),
  v('mlb-stl', 'baseball', 'Busch Stadium', 'St. Louis, MO', 'US', 38.6226, -90.1928, 'outdoors', ['st louis cardinals', 'st. louis cardinals', 'cardinals']),
  v('mlb-tb', 'baseball', 'Tropicana Field', 'St. Petersburg, FL', 'US', 27.7682, -82.6534, 'dome', ['tampa bay rays', 'rays']),
  v('mlb-tex', 'baseball', 'Globe Life Field', 'Arlington, TX', 'US', 32.7473, -97.0842, 'retractable_closed', ['texas rangers', 'rangers']),
  v('mlb-tor', 'baseball', 'Rogers Centre', 'Toronto, ON', 'INTL', 43.6414, -79.3894, 'retractable_closed', ['toronto blue jays', 'blue jays']),
  v('mlb-wsh', 'baseball', 'Nationals Park', 'Washington, DC', 'US', 38.873, -77.0074, 'outdoors', ['washington nationals', 'nationals']),

  // ── Premier League & Championship Soccer ─────────────────────────────────────
  v('epl-ars', 'soccer', 'Emirates Stadium', 'London', 'INTL', 51.5549, -0.1084, 'outdoors', ['arsenal', 'arsenal fc']),
  v('epl-avl', 'soccer', 'Villa Park', 'Birmingham', 'INTL', 52.5091, -1.8848, 'outdoors', ['aston villa', 'aston villa fc']),
  v('epl-bou', 'soccer', 'Vitality Stadium', 'Bournemouth', 'INTL', 50.7352, -1.8383, 'outdoors', ['bournemouth', 'afc bournemouth']),
  v('epl-bre', 'soccer', 'Gtech Community Stadium', 'London', 'INTL', 51.4907, -0.2886, 'outdoors', ['brentford', 'brentford fc']),
  v('epl-bha', 'soccer', 'Amex Stadium', 'Brighton', 'INTL', 50.8616, -0.0837, 'outdoors', ['brighton', 'brighton and hove albion', 'brighton & hove albion']),
  v('epl-bur', 'soccer', 'Turf Moor', 'Burnley', 'INTL', 53.789, -2.2302, 'outdoors', ['burnley', 'burnley fc']),
  v('epl-che', 'soccer', 'Stamford Bridge', 'London', 'INTL', 51.4817, -0.191, 'outdoors', ['chelsea', 'chelsea fc']),
  v('epl-cry', 'soccer', 'Selhurst Park', 'London', 'INTL', 51.3983, -0.0855, 'outdoors', ['crystal palace', 'crystal palace fc']),
  v('epl-eve', 'soccer', 'Hill Dickinson Stadium', 'Liverpool', 'INTL', 53.427, -3.0033, 'outdoors', ['everton', 'everton fc']),
  v('epl-ful', 'soccer', 'Craven Cottage', 'London', 'INTL', 51.4749, -0.2217, 'outdoors', ['fulham', 'fulham fc']),
  v('epl-ips', 'soccer', 'Portman Road', 'Ipswich', 'INTL', 52.0551, 1.1447, 'outdoors', ['ipswich', 'ipswich town']),
  v('epl-lee', 'soccer', 'Elland Road', 'Leeds', 'INTL', 53.7778, -1.5722, 'outdoors', ['leeds', 'leeds united']),
  v('epl-lei', 'soccer', 'King Power Stadium', 'Leicester', 'INTL', 52.6204, -1.1422, 'outdoors', ['leicester', 'leicester city']),
  v('epl-liv', 'soccer', 'Anfield', 'Liverpool', 'INTL', 53.4308, -2.9608, 'outdoors', ['liverpool', 'liverpool fc']),
  v('epl-mci', 'soccer', 'Etihad Stadium', 'Manchester', 'INTL', 53.4831, -2.2004, 'outdoors', ['manchester city', 'man city', 'manchester city fc']),
  v('epl-mun', 'soccer', 'Old Trafford', 'Manchester', 'INTL', 53.4631, -2.2913, 'outdoors', ['manchester united', 'man united', 'man utd', 'manchester utd']),
  v('epl-new', 'soccer', "St James' Park", 'Newcastle', 'INTL', 54.9756, -1.6217, 'outdoors', ['newcastle', 'newcastle united', 'newcastle utd']),
  v('epl-nfo', 'soccer', 'City Ground', 'Nottingham', 'INTL', 52.94, -1.1328, 'outdoors', ['nottingham forest', 'nottm forest']),
  v('epl-sou', 'soccer', "St Mary's Stadium", 'Southampton', 'INTL', 50.9058, -1.391, 'outdoors', ['southampton', 'southampton fc']),
  v('epl-sun', 'soccer', 'Stadium of Light', 'Sunderland', 'INTL', 54.9144, -1.3882, 'outdoors', ['sunderland', 'sunderland afc']),
  v('epl-tot', 'soccer', 'Tottenham Hotspur Stadium', 'London', 'INTL', 51.6042, -0.0662, 'outdoors', ['tottenham', 'tottenham hotspur', 'spurs']),
  v('epl-whu', 'soccer', 'London Stadium', 'London', 'INTL', 51.5387, -0.0166, 'outdoors', ['west ham', 'west ham united', 'west ham utd']),
  v('epl-wol', 'soccer', 'Molineux Stadium', 'Wolverhampton', 'INTL', 52.5903, -2.1304, 'outdoors', ['wolves', 'wolverhampton', 'wolverhampton wanderers']),

  // ── European Soccer (La Liga, Bundesliga, Serie A, Ligue 1, UCL) ─────────────
  v('eur-rma', 'soccer', 'Santiago Bernabéu', 'Madrid', 'INTL', 40.4531, -3.6883, 'retractable_open', ['real madrid']),
  v('eur-bar', 'soccer', 'Camp Nou', 'Barcelona', 'INTL', 41.3809, 2.1228, 'outdoors', ['barcelona', 'fc barcelona']),
  v('eur-atm', 'soccer', 'Metropolitano Stadium', 'Madrid', 'INTL', 40.4362, -3.5995, 'outdoors', ['atletico madrid', 'atlético madrid']),
  v('eur-sev', 'soccer', 'Ramón Sánchez-Pizjuán', 'Seville', 'INTL', 37.384, -5.9705, 'outdoors', ['sevilla', 'sevilla fc']),
  v('eur-rso', 'soccer', 'Anoeta', 'San Sebastián', 'INTL', 43.3014, -1.9736, 'outdoors', ['real sociedad']),
  v('eur-ath', 'soccer', 'San Mamés', 'Bilbao', 'INTL', 43.2641, -2.9494, 'outdoors', ['athletic bilbao', 'athletic club']),
  v('eur-vil', 'soccer', 'Estadio de la Cerámica', 'Villarreal', 'INTL', 39.9442, -0.1035, 'outdoors', ['villarreal']),
  v('eur-bet', 'soccer', 'Estadio Benito Villamarín', 'Seville', 'INTL', 37.3565, -5.9817, 'outdoors', ['real betis']),
  v('eur-bay', 'soccer', 'Allianz Arena', 'Munich', 'INTL', 48.2188, 11.6247, 'outdoors', ['bayern munich', 'bayern munchen', 'fc bayern']),
  v('eur-bvb', 'soccer', 'Signal Iduna Park', 'Dortmund', 'INTL', 51.4926, 7.4519, 'outdoors', ['borussia dortmund', 'dortmund']),
  v('eur-lev', 'soccer', 'BayArena', 'Leverkusen', 'INTL', 51.0383, 7.0022, 'outdoors', ['bayer leverkusen', 'leverkusen']),
  v('eur-rbl', 'soccer', 'Red Bull Arena', 'Leipzig', 'INTL', 51.3458, 12.3483, 'outdoors', ['rb leipzig', 'leipzig']),
  v('eur-sge', 'soccer', 'Deutsche Bank Park', 'Frankfurt', 'INTL', 50.0686, 8.6455, 'outdoors', ['eintracht frankfurt', 'frankfurt']),
  v('eur-vfb', 'soccer', 'MHPArena', 'Stuttgart', 'INTL', 48.7923, 9.232, 'outdoors', ['vfb stuttgart', 'stuttgart']),
  v('eur-psg', 'soccer', 'Parc des Princes', 'Paris', 'INTL', 48.8414, 2.253, 'outdoors', ['paris saint germain', 'paris saint-germain', 'psg']),
  v('eur-om', 'soccer', 'Stade Vélodrome', 'Marseille', 'INTL', 43.2698, 5.3959, 'outdoors', ['marseille', 'olympique marseille']),
  v('eur-ol', 'soccer', 'Groupama Stadium', 'Lyon', 'INTL', 45.7653, 4.9821, 'outdoors', ['lyon', 'olympique lyonnais']),
  v('eur-mon', 'soccer', 'Stade Louis II', 'Monaco', 'INTL', 43.7276, 7.4156, 'outdoors', ['as monaco', 'monaco']),
  v('eur-lil', 'soccer', 'Stade Pierre-Mauroy', 'Lille', 'INTL', 50.612, 3.1305, 'retractable_open', ['lille', 'losc lille']),
  v('eur-int', 'soccer', 'San Siro', 'Milan', 'INTL', 45.4781, 9.124, 'outdoors', ['inter', 'inter milan', 'internazionale']),
  v('eur-mil', 'soccer', 'San Siro', 'Milan', 'INTL', 45.4781, 9.124, 'outdoors', ['ac milan', 'milan']),
  v('eur-juv', 'soccer', 'Allianz Stadium', 'Turin', 'INTL', 45.1096, 7.6413, 'outdoors', ['juventus']),
  v('eur-nap', 'soccer', 'Stadio Diego Armando Maradona', 'Naples', 'INTL', 40.828, 14.193, 'outdoors', ['napoli', 'ssc napoli']),
  v('eur-rom', 'soccer', 'Stadio Olimpico', 'Rome', 'INTL', 41.9341, 12.4547, 'outdoors', ['as roma', 'roma']),
  v('eur-laz', 'soccer', 'Stadio Olimpico', 'Rome', 'INTL', 41.9341, 12.4547, 'outdoors', ['lazio', 'ss lazio']),
  v('eur-ata', 'soccer', 'Gewiss Stadium', 'Bergamo', 'INTL', 45.709, 9.6808, 'outdoors', ['atalanta']),
  v('eur-fio', 'soccer', 'Stadio Artemio Franchi', 'Florence', 'INTL', 43.7808, 11.2823, 'outdoors', ['fiorentina']),
  v('eur-aja', 'soccer', 'Johan Cruyff Arena', 'Amsterdam', 'INTL', 52.3144, 4.9419, 'retractable_open', ['ajax', 'afc ajax']),
  v('eur-psv', 'soccer', 'Philips Stadion', 'Eindhoven', 'INTL', 51.4417, 5.4675, 'outdoors', ['psv', 'psv eindhoven']),
  v('eur-fey', 'soccer', 'De Kuip', 'Rotterdam', 'INTL', 51.8939, 4.5233, 'outdoors', ['feyenoord']),
  v('eur-ben', 'soccer', 'Estádio da Luz', 'Lisbon', 'INTL', 38.7527, -9.1847, 'outdoors', ['benfica', 'sl benfica']),
  v('eur-por', 'soccer', 'Estádio do Dragão', 'Porto', 'INTL', 41.1618, -8.5836, 'outdoors', ['porto', 'fc porto']),
  v('eur-scp', 'soccer', 'Estádio José Alvalade', 'Lisbon', 'INTL', 38.7612, -9.1608, 'outdoors', ['sporting cp', 'sporting lisbon']),
  v('eur-cel', 'soccer', 'Celtic Park', 'Glasgow', 'INTL', 55.8497, -4.2055, 'outdoors', ['celtic', 'celtic fc']),
  v('eur-ran', 'soccer', 'Ibrox Stadium', 'Glasgow', 'INTL', 55.8532, -4.3093, 'outdoors', ['rangers', 'rangers fc']),

  // ── MLS (key US/Canada soccer stadiums) ──────────────────────────────────────
  v('mls-mia', 'soccer', 'Chase Stadium', 'Fort Lauderdale, FL', 'US', 26.193, -80.1611, 'outdoors', ['inter miami', 'inter miami cf']),
  v('mls-lafc', 'soccer', 'BMO Stadium', 'Los Angeles, CA', 'US', 34.0128, -118.2841, 'outdoors', ['lafc', 'los angeles fc']),
  v('mls-lag', 'soccer', 'Dignity Health Sports Park', 'Carson, CA', 'US', 33.8644, -118.2611, 'outdoors', ['la galaxy', 'los angeles galaxy']),
  v('mls-sea', 'soccer', 'Lumen Field', 'Seattle, WA', 'US', 47.5952, -122.3316, 'outdoors', ['seattle sounders', 'sounders']),
  v('mls-col', 'soccer', "Dick's Sporting Goods Park", 'Commerce City, CO', 'US', 39.8056, -104.8919, 'outdoors', ['colorado rapids', 'rapids']),
  v('mls-atl', 'soccer', 'Mercedes-Benz Stadium', 'Atlanta, GA', 'US', 33.7553, -84.4006, 'retractable_closed', ['atlanta united', 'atlanta utd']),
  v('mls-nycfc', 'soccer', 'Yankee Stadium', 'Bronx, NY', 'US', 40.8296, -73.9262, 'outdoors', ['new york city fc', 'nycfc']),
  v('mls-nyrb', 'soccer', 'Sports Illustrated Stadium', 'Harrison, NJ', 'US', 40.7368, -74.1502, 'outdoors', ['new york red bulls', 'ny red bulls']),
  v('mls-cin', 'soccer', 'TQL Stadium', 'Cincinnati, OH', 'US', 39.1114, -84.5222, 'outdoors', ['fc cincinnati']),
  v('mls-clb', 'soccer', 'Lower.com Field', 'Columbus, OH', 'US', 39.9685, -83.0171, 'outdoors', ['columbus crew']),
  v('mls-phi', 'soccer', 'Subaru Park', 'Chester, PA', 'US', 39.8328, -75.3789, 'outdoors', ['philadelphia union']),
  v('mls-orl', 'soccer', 'Inter&Co Stadium', 'Orlando, FL', 'US', 28.5411, -81.3893, 'outdoors', ['orlando city']),
  v('mls-atx', 'soccer', 'Q2 Stadium', 'Austin, TX', 'US', 30.3877, -97.7195, 'outdoors', ['austin fc']),
  v('mls-van', 'soccer', 'BC Place', 'Vancouver, BC', 'INTL', 49.2768, -123.112, 'retractable_closed', ['vancouver whitecaps']),
  v('mls-tor', 'soccer', 'BMO Field', 'Toronto, ON', 'INTL', 43.6332, -79.4186, 'outdoors', ['toronto fc']),
  v('mls-por', 'soccer', 'Providence Park', 'Portland, OR', 'US', 45.5216, -122.6917, 'outdoors', ['portland timbers']),
  v('mls-rsl', 'soccer', 'America First Field', 'Sandy, UT', 'US', 40.5829, -111.8934, 'outdoors', ['real salt lake']),
  v('mls-min', 'soccer', 'Allianz Field', 'Saint Paul, MN', 'US', 44.9528, -93.1651, 'outdoors', ['minnesota united']),
  v('mls-sd', 'soccer', 'Snapdragon Stadium', 'San Diego, CA', 'US', 32.7844, -117.1228, 'outdoors', ['san diego fc']),
]

// Pre-index normalized aliases by sport for O(1) exact lookup.
const BY_SPORT_EXACT = new Map<string, Map<string, Venue>>()
const BY_SPORT_LIST = new Map<string, Venue[]>()

for (const venue of VENUES) {
  let exact = BY_SPORT_EXACT.get(venue.sport)
  if (!exact) {
    exact = new Map()
    BY_SPORT_EXACT.set(venue.sport, exact)
  }
  let list = BY_SPORT_LIST.get(venue.sport)
  if (!list) {
    list = []
    BY_SPORT_LIST.set(venue.sport, list)
  }
  list.push(venue)
  for (const a of venue.aliases) exact.set(norm(a), venue)
}

/**
 * Resolves the home team's stadium for an outdoor sporting event.
 * Returns `null` for indoor sports (NBA, NHL, UFC, etc.) or unknown venues so callers never show
 * misleading weather for the wrong city.
 */
export function lookupVenue(homeTeam: string, sport: string, league?: string): Venue | null {
  if (!homeTeam || isIndoorSport(sport)) return null
  const q = norm(homeTeam)
  if (!q) return null

  const leagueNorm = norm(league ?? '')
  const preferCollege = sport === 'american_football' && /\b(ncaa|college|fbs|fcs|cfb)\b/.test(leagueNorm)
  const preferProNfl = sport === 'american_football' && /\bnfl\b/.test(leagueNorm)

  const exactMap = BY_SPORT_EXACT.get(sport)
  const list = BY_SPORT_LIST.get(sport)
  if (!exactMap || !list) return null

  const filterPool = (vs: Venue[]) => {
    if (preferCollege) return vs.filter((x) => x.key.startsWith('ncaaf-'))
    if (preferProNfl) return vs.filter((x) => x.key.startsWith('nfl-'))
    return vs
  }

  // 1. Exact alias match (respecting NFL vs NCAAF league when known)
  if (preferCollege || preferProNfl) {
    const pool = filterPool(list)
    for (const venue of pool) {
      if (venue.aliases.some((a) => norm(a) === q)) return venue
    }
  } else {
    const hit = exactMap.get(q)
    if (hit) return hit
  }

  // 2. Clean substring / word-boundary alias match on longest alias first (handles "FC Bayern Munich", "Denver Broncos (Home)", etc.)
  const pool = filterPool(list)
  let best: { venue: Venue; len: number } | null = null
  for (const venue of pool) {
    for (const alias of venue.aliases) {
      const a = norm(alias)
      if (a.length < 4) continue
      const words = ` ${q} `
      const target = ` ${a} `
      if (words.includes(target) && (!best || a.length > best.len)) {
        best = { venue, len: a.length }
      }
    }
  }
  return best?.venue ?? null
}
