// Function to validate email using regex
// function validateEmail(email) {
//     // Regular expression for validating an Email
//     const regex = /^[a-zA-Z0-9+_.-]+@[a-zA-Z0-9.-]+$/;
//     return regex.test(email);
// }
// module.exports = validateEmail;

// Function to validate email using regex
function validateEmail(email) {
    // Regular expression for validating an Email
    // const regex = /^[a-zA-Z0-9+_.-]+@[a-zA-Z0-9.-]+$/;
    const regex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    
    return regex.test(email);
}
module.exports = validateEmail;