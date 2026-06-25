function validatePassword(password) {
    // Minimum length of 8 characters and maximum length of 15 characters
    if (password.length < 8 || password.length > 15) {
        return false;
    }

    // At least one uppercase letter
    if (!/[A-Z]/.test(password)) {
        return false;
    }

    // At least one lowercase letter
    if (!/[a-z]/.test(password)) {
        return false;
    }

    // At least one digit
    if (!/\d/.test(password)) {
        return false;
    }

    // Additional criteria (e.g., special characters)
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
        return false;
    }

    // If all criteria are met
    return true;
}
module.exports = validatePassword;