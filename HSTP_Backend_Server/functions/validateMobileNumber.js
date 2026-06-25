function validateMobileNumber(number) {
    const pattern = /^[6-9]\d{9}$/; // Starts with 6, 7, 8, or 9 and has 10 digits

    return pattern.test(number);
}
module.exports=validateMobileNumber;