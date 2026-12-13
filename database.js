const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Database = require("better-sqlite3");

const DEFAULT_DATABASE_PATH = path.join(
	os.homedir(),
	".strive-course-prototype",
	"responses.sqlite"
);
const DATABASE_VERSION = 2;

function openDatabase(databasePath = DEFAULT_DATABASE_PATH) {
	if (databasePath !== ":memory:") {
		fs.mkdirSync(path.dirname(databasePath), { recursive: true });
	}

	const database = new Database(databasePath);
	database.pragma("foreign_keys = ON");
	database.pragma("journal_mode = WAL");

	const currentVersion = database.pragma("user_version", { simple: true });
	if (currentVersion > DATABASE_VERSION) {
		database.close();
		throw new Error(
			`Database version ${currentVersion} is newer than supported version ${DATABASE_VERSION}.`
		);
	}

	if (currentVersion < 1) {
		const migrate = database.transaction(() => {
			database.exec(`
				CREATE TABLE participants (
					id TEXT PRIMARY KEY,
					account_id TEXT UNIQUE,
					created_at TEXT NOT NULL
				);

				CREATE TABLE submissions (
					id TEXT PRIMARY KEY,
					participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
					course_item_id TEXT NOT NULL,
					submission_kind TEXT NOT NULL CHECK (
						submission_kind IN ('knowledge_check', 'quiz', 'survey', 'activity')
					),
					schema_version INTEGER NOT NULL CHECK (schema_version > 0),
					attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
					score_earned REAL,
					score_possible REAL,
					consent_version TEXT NOT NULL,
					consented_at TEXT NOT NULL,
					submitted_at TEXT NOT NULL,
					CHECK (
						(score_earned IS NULL AND score_possible IS NULL)
						OR (
							score_earned IS NOT NULL
							AND score_possible IS NOT NULL
							AND score_earned >= 0
							AND score_possible > 0
							AND score_earned <= score_possible
						)
					)
				);

				CREATE TABLE answers (
					submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
					question_id TEXT NOT NULL,
					answer_json TEXT NOT NULL CHECK (json_valid(answer_json)),
					PRIMARY KEY (submission_id, question_id)
				);

				CREATE INDEX submissions_by_participant
					ON submissions(participant_id, submitted_at);
				CREATE INDEX submissions_by_course_item
					ON submissions(course_item_id, submitted_at);
				CREATE INDEX answers_by_question
					ON answers(question_id);
			`);
			database.pragma("user_version = 1");
		});
		migrate();
	}

	if (currentVersion < 2) {
		const migrate = database.transaction(() => {
			database.exec(`
				CREATE TABLE course_reviews (
					id TEXT PRIMARY KEY,
					username TEXT NOT NULL CHECK (length(trim(username)) BETWEEN 1 AND 40),
					rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 10),
					review_text TEXT NOT NULL CHECK (length(trim(review_text)) BETWEEN 1 AND 2000),
					created_at TEXT NOT NULL
				);

				CREATE INDEX course_reviews_by_created_at
					ON course_reviews(created_at DESC);
			`);
			database.pragma("user_version = 2");
		});
		migrate();
	}

	return database;
}

module.exports = {
	DEFAULT_DATABASE_PATH,
	openDatabase
};
