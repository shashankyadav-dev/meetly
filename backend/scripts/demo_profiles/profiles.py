"""The 50 demo profiles. All people are made up.

`demoId` identifies a profile across runs and names its portrait file, so never
change or reuse one. Interests use the choice values of the `interests` profile
requirement (such as `live_music`) or free text, as the answers of users do.
"""

from typing import NamedTuple


class DemoProfile(NamedTuple):
    demo_id: str
    first_name: str
    date_of_birth: str
    city: str
    region: str
    interests: list
    # Hair style of the portrait, one of portraits.HAIR_STYLES.
    hair: str
    bio: str


PROFILES = [
    DemoProfile("demo-01", "Ananya", "1999-03-14", "Mumbai", "Maharashtra, India", ["film", "live_music", "Street photography"], "long", "Film editor who still buys paper cinema tickets. Sundays are for Bandra walks and arguing about endings."),
    DemoProfile("demo-02", "Kabir", "1994-07-22", "Bengaluru", "Karnataka, India", ["hiking", "cooking", "Cycling"], "beard", "Software engineer by weekday, Nandi Hills by sunrise. I make a very serious dosa."),
    DemoProfile("demo-03", "Meera", "1991-11-05", "Chennai", "Tamil Nadu, India", ["books", "Carnatic music", "yoga"], "bun", "Teacher, early riser, keeper of too many novels. Tell me what you are reading and I will bring filter coffee."),
    DemoProfile("demo-04", "Arjun", "1997-01-30", "New Delhi", "Delhi, India", ["film", "Football", "Street food"], "short", "I know which paratha stall is worth the queue. Midfielder on Saturdays, sore on Sundays."),
    DemoProfile("demo-05", "Zoya", "2001-09-18", "Lucknow", "Uttar Pradesh, India", ["books", "art", "Poetry"], "wavy", "Design student who writes couplets on bus tickets. Looking for slow conversations and good kebabs."),
    DemoProfile("demo-06", "Vikram", "1984-04-09", "Jaipur", "Rajasthan, India", ["travel", "Horse riding", "Architecture"], "beard", "Conservation architect restoring old havelis. Happiest with dust on my shoes and a flask of chai."),
    DemoProfile("demo-07", "Priyanka", "1988-06-27", "Kolkata", "West Bengal, India", ["live_music", "books", "Baking"], "bob", "Cellist, amateur baker, professional overthinker. My mishti doi has won over tougher crowds than you."),
    DemoProfile("demo-08", "Rahul", "1992-12-12", "Pune", "Maharashtra, India", ["hiking", "Badminton", "Board games"], "side", "Weekend trekker who carries extra snacks for everyone. Competitive only at Catan."),
    DemoProfile("demo-09", "Nisha", "1996-02-08", "Hyderabad", "Telangana, India", ["cooking", "travel", "Dance"], "curly", "Pharmacist with a Kathak habit. I judge cities by their biryani and have a spreadsheet to prove it."),
    DemoProfile("demo-10", "Imran", "1989-08-16", "Srinagar", "Jammu and Kashmir, India", ["hiking", "Skiing", "Photography"], "side", "Mountain guide. I can promise clear skies about half the time and kahwa all of the time."),
    DemoProfile("demo-11", "Kavya", "2003-05-21", "Mysuru", "Karnataka, India", ["yoga", "art", "Journaling"], "long", "Yoga teacher in training. I sketch strangers' dogs in the park and give their people the drawing."),
    DemoProfile("demo-12", "Rohit", "1979-10-03", "Ahmedabad", "Gujarat, India", ["cooking", "Kite flying", "Gardening"], "short", "Textile designer and single dad. My terrace has forty plants and one very good hammock."),
    DemoProfile("demo-13", "Tara", "1993-03-29", "Panaji", "Goa, India", ["Surfing", "live_music", "travel"], "wavy", "Marine biologist. I will point at the sea and name things. You bring the playlist."),
    DemoProfile("demo-14", "Devansh", "2000-11-11", "Indore", "Madhya Pradesh, India", ["Stand-up comedy", "Street food", "film"], "curly", "Accountant with an open mic problem. Laugh once and I will buy the poha."),
    DemoProfile("demo-15", "Leela", "1972-01-19", "Kochi", "Kerala, India", ["books", "cooking", "Birdwatching"], "bun", "Retired early from banking, now running a tiny bookshop by the water. Widowed, content and curious again."),
    DemoProfile("demo-16", "Aditya", "1995-06-06", "Chandigarh", "Punjab, India", ["Cycling", "Gym", "live_music"], "short", "Physiotherapist. I fix knees and ruin them again on long rides. Looking for someone to share the downhill."),
    DemoProfile("demo-17", "Sana", "1990-09-02", "Bhopal", "Madhya Pradesh, India", ["Wildlife", "travel", "Photography"], "bob", "I count tigers for a living, patiently. Dates can be patient too."),
    DemoProfile("demo-18", "Harsh", "1987-02-25", "Surat", "Gujarat, India", ["Cricket", "cooking", "Chess"], "beard", "Family business, own opinions. I open with the Sicilian and close with dessert."),
    DemoProfile("demo-19", "Ishita", "1998-07-13", "Dehradun", "Uttarakhand, India", ["hiking", "books", "Camping"], "long", "Forestry researcher. My idea of dressing up is clean boots. Ask me about oak trees at your own risk."),
    DemoProfile("demo-20", "Farhan", "1982-05-31", "Hyderabad", "Telangana, India", ["art", "Calligraphy", "film"], "side", "Calligrapher and slow-coffee person. I still write letters and I would like someone to write to."),
    DemoProfile("demo-21", "Rhea", "1994-10-20", "Mumbai", "Maharashtra, India", ["yoga", "Running", "live_music"], "bun", "Paediatric nurse training for my third half marathon. Night shifts have made me excellent at breakfast."),
    DemoProfile("demo-22", "Siddharth", "1976-12-07", "Bengaluru", "Karnataka, India", ["Vinyl records", "cooking", "travel"], "short", "Divorced, two teenagers, four hundred records. Looking for a duet, not a rescue."),
    DemoProfile("demo-23", "Pooja", "2002-04-04", "Nagpur", "Maharashtra, India", ["Badminton", "film", "Baking"], "curly", "Law student who wins arguments and loses keys. Orange barfi is my love language."),
    DemoProfile("demo-24", "Tenzin", "1996-08-28", "Gangtok", "Sikkim, India", ["hiking", "Guitar", "Photography"], "side", "I run a small homestay with a big view. Decent guitarist, better listener."),
    DemoProfile("demo-25", "Aditi", "1985-03-08", "Pune", "Maharashtra, India", ["Astronomy", "books", "travel"], "bob", "Astronomer. Yes, I will show you Saturn. No, I do not know your horoscope."),
    DemoProfile("demo-26", "Joel", "1991-01-15", "Shillong", "Meghalaya, India", ["live_music", "Guitar", "Football"], "wavy", "Sound engineer in the city of rain and rock bands. I have a spare umbrella and strong views on bass."),
    DemoProfile("demo-27", "Lakshmi", "1968-09-25", "Coimbatore", "Tamil Nadu, India", ["Gardening", "yoga", "Temple architecture"], "bun", "Botany professor, grandmother of one, and still the fastest walker in the group."),
    DemoProfile("demo-28", "Manav", "1999-12-19", "Noida", "Uttar Pradesh, India", ["Gaming", "Cricket", "Street food"], "curly", "Game developer. My characters have better hair than I do. Looking for a player two who cheats less."),
    DemoProfile("demo-29", "Diya", "1997-05-10", "Guwahati", "Assam, India", ["cooking", "Weaving", "travel"], "long", "I work with silk weavers and wear the results. Tea is not a drink here, it is a personality."),
    DemoProfile("demo-30", "Nikhil", "1990-06-18", "Visakhapatnam", "Andhra Pradesh, India", ["Scuba diving", "Running", "cooking"], "short", "Naval architect who prefers being under the boat. Beach runs at six, breakfast at seven, no exceptions."),
    DemoProfile("demo-31", "Sofia", "1993-02-17", "Lisbon", "Portugal", ["Surfing", "art", "cooking"], "wavy", "Tile restorer. I notice walls before people, but I am working on it."),
    DemoProfile("demo-32", "Omar", "1986-11-23", "Dubai", "United Arab Emirates", ["travel", "Tennis", "Architecture"], "beard", "Structural engineer, reluctant gym member, enthusiastic host. There is always one more plate at my table."),
    DemoProfile("demo-33", "Emily", "1995-04-26", "London", "England, United Kingdom", ["books", "live_music", "Pottery"], "bob", "Museum curator with clay under my nails. I will walk you past the queue and tell you the odd stories."),
    DemoProfile("demo-34", "Wei", "1992-08-08", "Singapore", "", ["Bouldering", "cooking", "Photography"], "side", "Data analyst who trusts hawker queues more than reviews. Climbing twice a week, falling more often."),
    DemoProfile("demo-35", "Hannah", "1981-07-07", "Berlin", "Germany", ["Cycling", "film", "Gardening"], "bob", "Documentary producer with an allotment. I bring tomatoes to parties and leave before midnight."),
    DemoProfile("demo-36", "Mateo", "1998-10-14", "Barcelona", "Catalonia, Spain", ["Football", "Dance", "art"], "curly", "Illustrator. Late dinners, long walks, terrible at whispering in galleries."),
    DemoProfile("demo-37", "Aisha", "1989-12-30", "Toronto", "Ontario, Canada", ["Running", "books", "Baking"], "curly", "Family doctor who reads the last page first. Winters are for sourdough and good company."),
    DemoProfile("demo-38", "Liam", "1974-03-11", "Dublin", "Ireland", ["live_music", "Sailing", "books"], "short", "Boatbuilder with a tin whistle and no shame. Grown kids, quiet house, room for a dog."),
    DemoProfile("demo-39", "Yuki", "2000-01-24", "Tokyo", "Japan", ["art", "Ceramics", "travel"], "long", "Animator in training. I collect stationery and tiny cafés with only six seats."),
    DemoProfile("demo-40", "Thabo", "1987-09-09", "Cape Town", "Western Cape, South Africa", ["hiking", "Wine tasting", "Jazz"], "beard", "Table Mountain is my gym. I teach history and tell the unofficial version after class."),
    DemoProfile("demo-41", "Ritika", "1992-05-02", "Gurugram", "Haryana, India", ["Pilates", "travel", "Podcasts"], "wavy", "Product manager trying to manage fewer products and more picnics."),
    DemoProfile("demo-42", "Samar", "1978-08-21", "Shimla", "Himachal Pradesh, India", ["Woodworking", "hiking", "books"], "beard", "I make furniture in a cold workshop with a warm stove. Apples from my own trees in October."),
    DemoProfile("demo-43", "Neha", "1986-10-29", "Patna", "Bihar, India", ["cooking", "Quizzing", "film"], "long", "District quiz champion, civil servant, litti chokha loyalist. I will know the capital of wherever."),
    DemoProfile("demo-44", "Alex", "1995-11-17", "Puducherry", "Puducherry, India", ["Surfing", "yoga", "Language learning"], "bob", "They/them. Café owner between two beaches and three languages. My croissants improve every monsoon."),
    DemoProfile("demo-45", "Gaurav", "2004-02-13", "Varanasi", "Uttar Pradesh, India", ["Tabla", "Street food", "books"], "side", "Music student by the river. Mornings on the ghats, evenings on the tabla. Neighbours are very kind."),
    DemoProfile("demo-46", "Sunita", "1964-06-15", "Udaipur", "Rajasthan, India", ["art", "travel", "Folk music"], "bob", "Painted miniatures for thirty years, now painting large. Looking for a travel companion who carries their own bag."),
    DemoProfile("demo-47", "Varun", "1993-09-06", "Thiruvananthapuram", "Kerala, India", ["Kayaking", "Astronomy", "cooking"], "short", "Rocket scientist, literally. I still cannot parallel park."),
    DemoProfile("demo-48", "Mitali", "1997-08-01", "Bhubaneswar", "Odisha, India", ["Dance", "Temple architecture", "Badminton"], "bun", "Odissi dancer and civil engineer. Good balance in both jobs."),
    DemoProfile("demo-49", "Pranav", "1983-01-07", "Mumbai", "Maharashtra, India", ["Running", "live_music", "Stand-up comedy"], "side", "Radio host with a face for illustration. I ask good questions and I do wait for the answers."),
    DemoProfile("demo-50", "Simran", "1990-04-13", "Amritsar", "Punjab, India", ["cooking", "Cycling", "Volunteering"], "wavy", "Dietitian who believes in butter. Sundays I volunteer in the community kitchen, and you are welcome to join."),
]
