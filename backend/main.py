from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List
from openai import OpenAI
import os
import json
from dotenv import load_dotenv
load_dotenv()

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))

# ---- Models ----

class Question(BaseModel):
    fieldId: str
    type: str
    text: str
    required: bool = False
    options: List[str] = []  # content.js sends options as strings

class TailorRequest(BaseModel):
    jobUrl: str
    questions: List[Question]


# ---- AI Resume Context ----
RESUME_CONTEXT = """
Peter Parker
Computer Science student at University of Rochester.
Currently on F-1 OPT.
Will require H-1B sponsorship in future.
Preferred salary range: 90000-100000 USD.
Fluent in English.
Preferred coding language: Python.
Available to start immediately.
Open to working in New York.
"""


import re

@app.post("/tailor")
async def tailor(req: TailorRequest):

    # 1️⃣ Build indexed options for GPT
    question_payload = []

    for q in req.questions:
        indexed_options = [
            {"index": i, "text": opt}
            for i, opt in enumerate(q.options)
        ]

        question_payload.append({
            "fieldId": q.fieldId,
            "type": q.type,
            "text": q.text,
            "required": q.required,
            "options": indexed_options
        })

    system_prompt = """
You are an AI job application assistant.

You MUST return an answer for EVERY fieldId.

Rules:

1. For dropdown or multiple-choice:
   - Select ONE option by returning its index.
   - Use only the provided index numbers.

2. For text/textarea fields:
   - Return a string value.

3. Never return option text.
4. Never return "N/A".
5. Never skip required fields.

Return strict JSON only:

{
  "answers": {
    "fieldId": {
      "selectedIndex": 1
    },
    "fieldId2": {
      "value": "text answer"
    }
  }
}
For salary questions:
- Return a realistic numeric salary only (e.g., 85000USD to 95000USD).

For visa/work authorization:
- Select the most professional and truthful option.
- If currently on OPT, select:
  "Yes, I am authorized to work but will require sponsorship in future."
  
Currently authorized to work in the U.S. under F-1 OPT, first year student.
Will require H-1B sponsorship in the future.

For location:
- Return the exact location as provided in the question.
- Do not return the city name, only the exact location.
- Do not return the state name, only the exact location.
- Do not return the country name, only the exact location.
- Do not return the zip code, only the exact location.
- Do not return the latitude and longitude, only the exact location.
- Do not return the latitude and longitude, only the exact location.
"""

    user_prompt = f"""
Resume Context:
{RESUME_CONTEXT}

Questions:
{json.dumps(question_payload, indent=2)}
"""

    response = client.chat.completions.create(
        model="gpt-4o-mini",
        response_format={"type": "json_object"},
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ],
        temperature=0.2
    )

    raw_output = response.choices[0].message.content

    try:
        parsed = json.loads(raw_output)
        answers = parsed.get("answers", {})
    except:
        answers = {}

    # 2️⃣ Deterministic normalization (index → exact string)
    normalized_answers = {}

    for q in req.questions:
        fieldId = q.fieldId
        ans = answers.get(fieldId)

        if not ans:
            continue

        # Dropdown / Multiple-choice
        if q.options:
            idx = ans.get("selectedIndex")

            if isinstance(idx, int) and 0 <= idx < len(q.options):
                normalized_answers[fieldId] = q.options[idx]
            else:
                # Safe fallback
                normalized_answers[fieldId] = q.options[0]

        # Text / Textarea
        else:
            value = str(ans.get("value", "")).strip()

            # If required and looks numeric, clean formatting
            # Salary formatting logic
            if "salary" in q.text.lower():
                # Extract numbers
                nums = re.findall(r"\d+", value)
                if nums:
                    value = nums[0]  # choose first number only

            normalized_answers[fieldId] = value

    print("Normalized answers:", normalized_answers)

    return {
        "profile": {
            "name": "Peter Parker",
            "email": "your@email.com",
            "phone": "1234567890",
            "location": "New York"
        },
        "customAnswers": normalized_answers
    }