import type { Language } from "@/shared/lib/i18n"

// Two independent sentences yield 120 short messages in each language.
const messages = {
  ru: {
    first: [
      "Ещё один шаг сделан.",
      "У тебя есть несколько минут для себя.",
      "Этот отрезок работы позади.",
      "Сейчас можно замедлиться.",
      "У любой длинной дороги есть привалы.",
      "Отдых тоже входит в план.",
      "Сделанное останется с тобой.",
      "Необязательно успеть всё за один раз.",
      "Твоё внимание заслуживает передышки.",
      "Маленькие шаги складываются в большой путь.",
      "Даже короткая пауза имеет значение.",
      "Время немного переключиться.",
    ],
    second: [
      "Посмотри вдаль и дай глазам отдохнуть.",
      "Встань и немного пройдись.",
      "Сделай глоток воды.",
      "Вспомни, что сегодня получилось.",
      "Расслабь плечи и кисти рук.",
      "Сделай спокойный вдох и медленный выдох.",
      "Отложи телефон на пару минут.",
      "Потянись, если хочется.",
      "Прислушайся к звукам вокруг.",
      "Позволь себе немного тишины.",
    ],
  },
  en: {
    first: [
      "Another step taken.",
      "You have a few minutes to yourself.",
      "That stretch of work is behind you.",
      "You can slow down now.",
      "Every long journey has rest stops.",
      "Rest is part of the plan.",
      "You keep the progress you made.",
      "You don’t have to do it all at once.",
      "Your attention deserves a break.",
      "Little steps add up.",
      "Even a short pause matters.",
      "Time to switch gears.",
    ],
    second: [
      "Look into the distance and rest your eyes.",
      "Stand up and take a few steps.",
      "Have a sip of water.",
      "Recall something that went well today.",
      "Relax your shoulders and hands.",
      "Breathe in gently and exhale slowly.",
      "Put your phone aside for a moment.",
      "Stretch if you feel like it.",
      "Listen to the sounds around you.",
      "Enjoy a moment of quiet.",
    ],
  },
}

export function breakMessage(id: string, language: Language) {
  const { first, second } = messages[language]
  const index = Array.from(id).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0)
  return first[index % first.length] + " " + second[Math.floor(index / first.length) % second.length]
}
