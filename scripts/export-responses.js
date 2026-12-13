const { DEFAULT_DATABASE_PATH, openDatabase } = require("../database");

const database = openDatabase(process.env.STRIVE_DB_PATH || DEFAULT_DATABASE_PATH);

try {
	const submissions = database.prepare(`
		SELECT
			submissions.id,
			submissions.participant_id AS participantId,
			submissions.course_item_id AS courseItemId,
			submissions.submission_kind AS kind,
			submissions.schema_version AS schemaVersion,
			submissions.attempt_number AS attemptNumber,
			submissions.score_earned AS scoreEarned,
			submissions.score_possible AS scorePossible,
			submissions.consent_version AS consentVersion,
			submissions.consented_at AS consentedAt,
			submissions.submitted_at AS submittedAt
		FROM submissions
		ORDER BY submissions.submitted_at, submissions.id
	`).all();

	const answers = database.prepare(`
		SELECT submission_id AS submissionId, question_id AS questionId, answer_json AS answerJson
		FROM answers
		ORDER BY submission_id, question_id
	`).all();
	const answersBySubmission = new Map();
	for (const row of answers) {
		if (!answersBySubmission.has(row.submissionId)) {
			answersBySubmission.set(row.submissionId, {});
		}
		answersBySubmission.get(row.submissionId)[row.questionId] = JSON.parse(row.answerJson);
	}

	const output = submissions.map((submission) => ({
		...submission,
		answers: answersBySubmission.get(submission.id) || {}
	}));
	process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
} finally {
	database.close();
}
