import type { ProfileRequirementInput } from '../schemas/profileRequirement.ts'

const toChoices = (choices: Record<string, string>) =>
  Object.entries(choices).map(([value, label]) => ({ value, label }))

// Applied to each data type separately, which keeps `validation` checked.
type WithoutDefaults<T> = T extends unknown
  ? Omit<T, 'isActive' | 'displayOrder'>
  : never

const requirements: WithoutDefaults<ProfileRequirementInput>[] = [
  {
    field: 'firstName',
    label: 'First name',
    description: 'The first name shown on the profile.',
    dataType: 'text',
    isRequired: true,
    validation: { maxLength: 50 },
    inputMethod: 'chat',
  },
  {
    field: 'dateOfBirth',
    label: 'Date of birth',
    description: 'Date of birth as YYYY-MM-DD.',
    dataType: 'date_of_birth',
    isRequired: true,
    validation: { minAge: 18, maxAge: 100 },
    inputMethod: 'date_picker',
  },
  {
    field: 'gender',
    label: 'Gender',
    description: 'The gender of the user.',
    dataType: 'choice',
    isRequired: true,
    validation: {
      choices: toChoices({
        woman: 'Woman',
        man: 'Man',
        non_binary: 'Non-binary',
      }),
    },
    inputMethod: 'single_select',
  },
  {
    field: 'partnerGenderPreference',
    label: 'Partner gender preference',
    description: 'The genders the user wants to meet.',
    dataType: 'choices',
    isRequired: true,
    validation: {
      choices: toChoices({
        women: 'Women',
        men: 'Men',
        non_binary: 'Non-binary people',
      }),
      maxItems: 3,
    },
    inputMethod: 'multi_select',
  },
  {
    field: 'location',
    label: 'Location',
    description: 'Where the user is based, from GPS or a place search.',
    dataType: 'location',
    isRequired: true,
    validation: {},
    inputMethod: 'location_picker',
  },
  {
    field: 'whyDateNow',
    label: 'Why date now',
    description:
      'The reason: what makes the user want to date at this point in their life, in their own words. Not what kind of relationship they want.',
    dataType: 'text',
    isRequired: true,
    validation: { maxLength: 500 },
    inputMethod: 'chat',
  },
  {
    field: 'relationshipIntention',
    label: 'Relationship intention',
    description:
      'The goal: what kind of relationship the user is hoping to find. Not why they date now.',
    dataType: 'choice',
    isRequired: true,
    validation: {
      choices: toChoices({
        long_term: 'Long-term',
        casual: 'Something casual',
        friends: 'New friends',
        not_sure: 'Not sure yet',
      }),
      allowCustom: true,
    },
    inputMethod: 'single_select',
  },
  {
    field: 'interests',
    label: 'Interests and hobbies',
    description: 'What the user enjoys doing.',
    dataType: 'choices',
    isRequired: false,
    validation: {
      choices: toChoices({
        travel: 'Travel',
        cooking: 'Cooking',
        live_music: 'Live music',
        hiking: 'Hiking',
        books: 'Books',
        film: 'Film',
        yoga: 'Yoga',
        art: 'Art',
      }),
      allowCustom: true,
      maxItems: 20,
    },
    inputMethod: 'multi_select',
  },
  {
    field: 'drinkingAndSmoking',
    label: 'Drinking and smoking habits',
    description:
      'Whether the user drinks alcohol, smokes tobacco, does both or neither. Soft drinks do not count as drinking.',
    dataType: 'choice',
    isRequired: true,
    validation: {
      choices: toChoices({
        neither: 'Neither',
        drinks_only: 'Drinks only',
        smokes_only: 'Smokes only',
        both: 'Both',
      }),
    },
    inputMethod: 'single_select',
  },
  {
    field: 'dealBreakers',
    label: 'Deal breakers',
    description: 'What the user would not accept in a partner.',
    dataType: 'choices',
    isRequired: true,
    validation: {
      choices: [
        ...toChoices({
          smoking: 'Smoking',
          drinking: 'Drinking',
          wants_children: 'Wants children',
          no_children: 'Does not want children',
          long_distance: 'Long distance',
        }),
        { value: 'none', label: 'None', isExclusive: true },
      ],
      allowCustom: true,
      maxItems: 20,
    },
    inputMethod: 'multi_select',
  },
  {
    field: 'foodPreference',
    label: 'Food preferences',
    description: 'What the user eats.',
    dataType: 'choice',
    isRequired: false,
    validation: {
      choices: toChoices({
        vegetarian: 'Vegetarian',
        vegan: 'Vegan',
        eggetarian: 'Eggetarian',
        non_vegetarian: 'Non-vegetarian',
        jain: 'Jain',
        no_preference: 'No preference',
      }),
    },
    inputMethod: 'single_select',
  },
  {
    field: 'profession',
    label: 'Profession',
    description: 'What the user does for work.',
    dataType: 'text',
    isRequired: false,
    validation: { maxLength: 100 },
    inputMethod: 'chat',
  },
  {
    field: 'education',
    label: 'Education',
    description: 'The education of the user.',
    dataType: 'choice',
    isRequired: false,
    validation: {
      choices: toChoices({
        high_school: 'High school',
        diploma: 'Diploma',
        bachelors: 'Bachelor’s',
        masters: 'Master’s',
        doctorate: 'Doctorate',
      }),
      allowCustom: true,
    },
    inputMethod: 'single_select',
  },
  {
    field: 'photos',
    label: 'Profile photos',
    description: 'IDs of uploaded photos, main photo first.',
    dataType: 'photos',
    isRequired: true,
    validation: { minItems: 1, maxItems: 6 },
    inputMethod: 'photo_upload',
  },
  {
    field: 'bio',
    label: 'Profile bio',
    description:
      'Suggested from the earlier answers. Counts only once the user has approved or edited it.',
    dataType: 'bio',
    isRequired: true,
    validation: { maxLength: 500 },
    inputMethod: 'bio_review',
  },
]

/** Starting point for an empty database. MongoDB is what the app reads. */
export const initialRequirements: ProfileRequirementInput[] = requirements.map(
  (requirement, index) => ({
    ...requirement,
    isActive: true,
    displayOrder: index + 1,
  }),
)
