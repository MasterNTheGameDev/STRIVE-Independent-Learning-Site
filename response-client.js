(function () {
	const CONSENT_VERSION = "hosted-response-v2";
	const forms = document.querySelectorAll("form[data-course-item]");
	const apiBaseUrl = (window.STRIVE_API_BASE_URL || "").replace(/\/+$/, "");

	function optionLabel(control) {
		const label = control.labels && control.labels[0];
		return label ? label.textContent.replace(/\s+/g, " ").trim() : "";
	}

	function collectAnswers(form) {
		const kind = form.dataset.submissionKind;
		const controls = Array.from(form.elements).filter(function (control) {
			return control.name
				&& control.type !== "submit"
				&& control.type !== "button"
				&& control.type !== "reset";
		});
		const groups = new Map();
		controls.forEach(function (control) {
			if (!groups.has(control.name)) groups.set(control.name, []);
			groups.get(control.name).push(control);
		});

		const answers = {};
		for (const [name, group] of groups) {
			const first = group[0];
			if (first.type === "radio") {
				const selected = group.find(function (control) { return control.checked; });
				if (selected) {
					answers[name] = {
						choice: group.indexOf(selected) + 1,
						label: optionLabel(selected)
					};
				}
			} else if (first.type === "checkbox") {
				const selected = group.filter(function (control) { return control.checked; });
				if (selected.length) {
					answers[name] = selected.map(function (control) {
						return {
							choice: group.indexOf(control) + 1,
							label: optionLabel(control)
						};
					});
				}
			} else if (first.tagName === "SELECT") {
				const option = first.options[first.selectedIndex];
				answers[name] = {
					value: first.value,
					label: option ? option.textContent.trim() : ""
				};
			} else {
				answers[name] = first.value;
			}
		}
		return answers;
	}

	function addConsentAndStatus(form) {
		const consent = document.createElement("section");
		consent.className = "response-data-notice";
		const heading = document.createElement("h2");
		heading.textContent = "Course response data notice";
		const notice = document.createElement("p");
		notice.textContent = "This form sends your answers to the STRIVE course API for storage. Some questions concern autism, age, or personal circumstances. Do not enter real names, contact details, or other identifying information. Only submit if you are comfortable with the course team storing your answers.";
		const label = document.createElement("label");
		label.className = "response-consent";
		const checkbox = document.createElement("input");
		checkbox.type = "checkbox";
		checkbox.required = true;
		checkbox.dataset.responseConsent = "true";
		label.append(checkbox, document.createTextNode(" I agree to send and store this course response."));
		consent.append(heading, notice, label);

		const submitButton = form.querySelector('button[type="submit"], input[type="submit"]');
		if (submitButton && submitButton.parentElement === form) {
			form.insertBefore(consent, submitButton);
		} else {
			form.append(consent);
		}

		const status = document.createElement("p");
		status.className = "submission-status";
		status.setAttribute("role", "status");
		status.setAttribute("aria-live", "polite");
		status.hidden = true;
		const results = form.querySelector(".quiz-results");
		if (results) {
			form.insertBefore(status, results);
		} else {
			form.append(status);
		}
		return { checkbox, status, submitButton };
	}

	forms.forEach(function (form) {
		const { checkbox, status, submitButton } = addConsentAndStatus(form);
		form.addEventListener("submit", async function (event) {
			event.preventDefault();
			if (!form.checkValidity()) {
				form.reportValidity();
				return;
			}

			if (submitButton) submitButton.disabled = true;
			status.hidden = false;
			status.className = "submission-status";
			status.textContent = "Sending your response to the course API…";

			try {
				const response = await fetch(`${apiBaseUrl}/api/submissions`, {
					method: "POST",
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						courseItemId: form.dataset.courseItem,
						kind: form.dataset.submissionKind,
						schemaVersion: Number(form.dataset.schemaVersion),
						consentAccepted: checkbox.checked,
						consentVersion: CONSENT_VERSION,
						answers: collectAnswers(form)
					})
				});
				const result = await response.json();
				if (!response.ok) {
					throw new Error(result.error || "The response could not be saved.");
				}

				status.className = "submission-status submission-status-success";
				status.textContent = "Your response was saved.";
			} catch (error) {
				status.className = "submission-status submission-status-error";
				status.textContent = "Could not save your response. Check that the course API is configured and available, then try again.";
			} finally {
				if (submitButton) submitButton.disabled = false;
			}
		});
	});
})();
