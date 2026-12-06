// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title HarvestLoan
/// @notice Community crop loan for one grower. Play-money demo of a loan
///         participation, not a claim on land.
///
/// Waterfall, written down so it matches the agreement investors see:
/// senior interest is paid before junior principal.
///   senior pool  S(C) = min(C, senior units × senior cap)
///   junior pool  J(C) = min(C − S(C), junior units × junior cap)
///   anything above the agreed repayment is returned to the payer
///
/// Units are not transferable. Both classes must fill before the farmer is
/// paid. A missed deadline refunds every deposit and creates no debt.
/// Holders are paid once, when the loan is explicitly closed.
contract HarvestLoan {
    enum Phase {
        Funding,
        Funded,
        Cancelled,
        Settled
    }

    enum DisplayStatus {
        Funding,
        OnTrack,
        PastDue,
        Resolved,
        Cancelled
    }

    struct Loan {
        address farmer;
        address asset;
        uint256 unit;
        uint256 firstTarget;
        uint256 secondTarget;
        uint256 firstCapPerUnit;
        uint256 secondCapPerUnit;
        uint64 fundBy;
        uint64 dueAt;
        uint256 firstFilled;
        uint256 secondFilled;
        uint256 repaid;
        uint256 grossCollected;
        uint256 returnedExcess;
        uint256 claimedTotal;
        uint256 refundedTotal;
        uint256 depositHeld;
        uint256 firstPool;
        uint256 secondPool;
        bytes32 termsHash;
        bytes32 agreementHash;
        // Set at close. A claim takes its share of what is left, so the last claim takes the remainder.
        uint256 firstPoolLeft;
        uint256 secondPoolLeft;
        uint256 firstUnitsLeft;
        uint256 secondUnitsLeft;
        Phase phase;
        string purpose;
    }

    uint256 public loanCount;
    mapping(uint256 => Loan) private _loans;
    mapping(uint256 => mapping(address => uint256)) public firstUnitsOf;
    mapping(uint256 => mapping(address => uint256)) public secondUnitsOf;
    mapping(uint256 => mapping(address => bool)) public paidOut;
    mapping(uint256 => mapping(bytes32 => bool)) public paymentUsed;

    event LoanOpened(uint256 indexed id, address indexed farmer, bytes32 termsHash, uint256 repaymentDue);
    event UnitsPurchased(uint256 indexed id, address indexed investor, bool paidFirst, uint256 units, string source);
    event PrincipalReleased(uint256 indexed id, address indexed farmer, uint256 amount);
    event LoanCancelled(uint256 indexed id);
    event DepositRefunded(uint256 indexed id, address indexed investor, uint256 amount);
    event Repaid(
        uint256 indexed id,
        address indexed from,
        bytes32 indexed paymentId,
        uint256 accepted,
        uint256 returnedToPayer,
        uint256 totalAccepted
    );
    event LoanSettled(uint256 indexed id, uint256 firstPool, uint256 secondPool, uint256 stillOwed);
    event Claimed(uint256 indexed id, address indexed investor, uint256 amount);

    error BadTerms();
    error UnknownLoan();
    error WrongPhase();
    error TooManyUnits();
    error FundingClosed();
    error DeadlinePending();
    error NothingToWithdraw();
    error AlreadyClaimed();
    error SettleNotAllowed();
    error TransferFailed();
    error DuplicatePayment();

    function open(
        address asset,
        uint256 unit,
        uint256 firstTarget,
        uint256 secondTarget,
        uint256 firstCapPerUnit,
        uint256 secondCapPerUnit,
        uint64 fundBy,
        uint64 dueAt,
        bytes32 agreement,
        string calldata purpose
    ) external returns (uint256 id) {
        if (asset == address(0) || unit == 0 || firstTarget == 0 || secondTarget == 0) revert BadTerms();
        if (agreement == bytes32(0)) revert BadTerms();
        if (firstCapPerUnit < unit || secondCapPerUnit < unit) revert BadTerms();
        if (fundBy <= block.timestamp || dueAt <= fundBy) revert BadTerms();
        if (bytes(purpose).length == 0 || bytes(purpose).length > 180) revert BadTerms();

        id = ++loanCount;
        Loan storage loan = _loans[id];
        loan.farmer = msg.sender;
        loan.asset = asset;
        loan.unit = unit;
        loan.firstTarget = firstTarget;
        loan.secondTarget = secondTarget;
        loan.firstCapPerUnit = firstCapPerUnit;
        loan.secondCapPerUnit = secondCapPerUnit;
        loan.fundBy = fundBy;
        loan.dueAt = dueAt;
        loan.phase = Phase.Funding;
        loan.agreementHash = agreement;
        loan.purpose = purpose;
        loan.termsHash = keccak256(
            abi.encode(
                msg.sender,
                asset,
                unit,
                firstTarget,
                secondTarget,
                firstCapPerUnit,
                secondCapPerUnit,
                fundBy,
                dueAt,
                agreement,
                keccak256(bytes(purpose)),
                keccak256("senior-interest-before-junior-principal")
            )
        );

        emit LoanOpened(id, msg.sender, loan.termsHash, _due(loan));
    }

    /// @param source Where the simulated deposit came from. "local" or another
    ///        chain name. Either way it joins this loan's one pool.
    function fund(uint256 id, bool paidFirst, uint256 units, string calldata source) external {
        Loan storage loan = _loan(id);
        if (loan.phase != Phase.Funding) revert WrongPhase();
        if (block.timestamp >= loan.fundBy) revert FundingClosed();
        if (units == 0 || bytes(source).length == 0 || bytes(source).length > 32) revert BadTerms();

        if (paidFirst) {
            if (loan.firstFilled + units > loan.firstTarget) revert TooManyUnits();
            loan.firstFilled += units;
            firstUnitsOf[id][msg.sender] += units;
        } else {
            if (loan.secondFilled + units > loan.secondTarget) revert TooManyUnits();
            loan.secondFilled += units;
            secondUnitsOf[id][msg.sender] += units;
        }

        uint256 deposit = units * loan.unit;
        loan.depositHeld += deposit;
        _pull(loan.asset, msg.sender, deposit);
        emit UnitsPurchased(id, msg.sender, paidFirst, units, source);

        if (loan.firstFilled == loan.firstTarget && loan.secondFilled == loan.secondTarget) {
            uint256 principal = (loan.firstTarget + loan.secondTarget) * loan.unit;
            loan.phase = Phase.Funded;
            loan.depositHeld -= principal;
            _push(loan.asset, loan.farmer, principal);
            emit PrincipalReleased(id, loan.farmer, principal);
        }
    }

    function cancel(uint256 id) external {
        Loan storage loan = _loan(id);
        if (loan.phase != Phase.Funding) revert WrongPhase();
        if (block.timestamp < loan.fundBy) revert DeadlinePending();
        loan.phase = Phase.Cancelled;
        emit LoanCancelled(id);
    }

    function refund(uint256 id) external {
        Loan storage loan = _loan(id);
        if (loan.phase != Phase.Cancelled) revert WrongPhase();
        if (paidOut[id][msg.sender]) revert AlreadyClaimed();

        uint256 units = firstUnitsOf[id][msg.sender] + secondUnitsOf[id][msg.sender];
        if (units == 0) revert NothingToWithdraw();

        paidOut[id][msg.sender] = true;
        firstUnitsOf[id][msg.sender] = 0;
        secondUnitsOf[id][msg.sender] = 0;
        uint256 amount = units * loan.unit;
        loan.depositHeld -= amount;
        loan.refundedTotal += amount;
        _push(loan.asset, msg.sender, amount);
        emit DepositRefunded(id, msg.sender, amount);
    }

    /// @notice One receipt. The same payment id cannot be applied twice.
    ///         Cash above the amount still owed goes back to the payer.
    function repay(uint256 id, bytes32 paymentId, uint256 amount) external {
        if (amount == 0 || paymentId == bytes32(0)) revert BadTerms();
        if (paymentUsed[id][paymentId]) revert DuplicatePayment();
        Loan storage loan = _loan(id);
        if (loan.phase != Phase.Funded) revert WrongPhase();

        paymentUsed[id][paymentId] = true;
        uint256 due = _due(loan);
        uint256 room = loan.repaid >= due ? 0 : due - loan.repaid;
        uint256 accepted = amount > room ? room : amount;
        uint256 excess = amount - accepted;

        _pull(loan.asset, msg.sender, amount);
        loan.grossCollected += amount;
        loan.repaid += accepted;
        if (excess > 0) {
            loan.returnedExcess += excess;
            _push(loan.asset, msg.sender, excess);
        }

        emit Repaid(id, msg.sender, paymentId, accepted, excess, loan.repaid);
    }

    /// @notice Explicit close. A shortfall stays a shortfall until this is called.
    ///         Passing the due date does not itself resolve the loan.
    function settle(uint256 id) external {
        Loan storage loan = _loan(id);
        if (loan.phase != Phase.Funded) revert WrongPhase();
        if (msg.sender != loan.farmer && block.timestamp < loan.dueAt) revert SettleNotAllowed();

        (uint256 firstPool, uint256 secondPool,) = _pools(loan, loan.repaid);
        loan.firstPool = firstPool;
        loan.secondPool = secondPool;
        loan.firstPoolLeft = firstPool;
        loan.secondPoolLeft = secondPool;
        loan.firstUnitsLeft = loan.firstFilled;
        loan.secondUnitsLeft = loan.secondFilled;
        loan.phase = Phase.Settled;

        uint256 due = _due(loan);
        uint256 stillOwed = loan.repaid >= due ? 0 : due - loan.repaid;
        emit LoanSettled(id, firstPool, secondPool, stillOwed);
    }

    /// @notice One payout per holder, from the closed totals.
    ///         Rounding rule: a holder gets their units' share of the pool that is
    ///         left, rounded down. The last holder in each class to claim gets the
    ///         exact remainder. Every unit of cash is paid and none is left behind.
    function claim(uint256 id) external {
        Loan storage loan = _loan(id);
        if (loan.phase != Phase.Settled) revert WrongPhase();
        if (paidOut[id][msg.sender]) revert AlreadyClaimed();

        uint256 firstUnits = firstUnitsOf[id][msg.sender];
        uint256 secondUnits = secondUnitsOf[id][msg.sender];
        uint256 amount = 0;
        if (firstUnits > 0) {
            uint256 share = firstUnits * loan.firstPoolLeft / loan.firstUnitsLeft;
            loan.firstPoolLeft -= share;
            loan.firstUnitsLeft -= firstUnits;
            amount += share;
        }
        if (secondUnits > 0) {
            uint256 share = secondUnits * loan.secondPoolLeft / loan.secondUnitsLeft;
            loan.secondPoolLeft -= share;
            loan.secondUnitsLeft -= secondUnits;
            amount += share;
        }

        paidOut[id][msg.sender] = true;
        loan.claimedTotal += amount;
        if (amount > 0) _push(loan.asset, msg.sender, amount);
        emit Claimed(id, msg.sender, amount);
    }

    function preview(uint256 id, uint256 collected)
        external
        view
        returns (
            uint256 firstPerUnit,
            uint256 secondPerUnit,
            uint256 firstPool,
            uint256 secondPool,
            uint256 surplus,
            uint256 stillOwed
        )
    {
        Loan storage loan = _loan(id);
        (firstPool, secondPool, surplus) = _pools(loan, collected);
        firstPerUnit = firstPool / loan.firstTarget;
        secondPerUnit = secondPool / loan.secondTarget;
        uint256 due = _due(loan);
        stillOwed = collected >= due ? 0 : due - collected;
    }

    function outstanding(uint256 id) external view returns (uint256) {
        Loan storage loan = _loan(id);
        if (loan.phase == Phase.Funding || loan.phase == Phase.Cancelled) return 0;
        uint256 due = _due(loan);
        if (loan.repaid >= due) return 0;
        return due - loan.repaid;
    }

    function displayStatus(uint256 id) external view returns (DisplayStatus) {
        Loan storage loan = _loan(id);
        if (loan.phase == Phase.Funding) return DisplayStatus.Funding;
        if (loan.phase == Phase.Cancelled) return DisplayStatus.Cancelled;
        if (loan.phase == Phase.Settled) return DisplayStatus.Resolved;
        if (block.timestamp >= loan.dueAt && loan.repaid < _due(loan)) return DisplayStatus.PastDue;
        return DisplayStatus.OnTrack;
    }

    function repaymentDue(uint256 id) external view returns (uint256) {
        return _due(_loan(id));
    }

    function books(uint256 id)
        external
        view
        returns (
            uint256 deposited,
            uint256 disbursed,
            uint256 refunded,
            uint256 depositsStillHeld,
            uint256 grossCollected,
            uint256 accepted,
            uint256 returnedExcess,
            uint256 claimed
        )
    {
        Loan storage loan = _loan(id);
        deposited = (loan.firstFilled + loan.secondFilled) * loan.unit;
        bool released = loan.phase == Phase.Funded || loan.phase == Phase.Settled;
        disbursed = released ? (loan.firstTarget + loan.secondTarget) * loan.unit : 0;
        refunded = loan.refundedTotal;
        depositsStillHeld = loan.depositHeld;
        grossCollected = loan.grossCollected;
        accepted = loan.repaid;
        returnedExcess = loan.returnedExcess;
        claimed = loan.claimedTotal;
    }

    function terms(uint256 id)
        external
        view
        returns (
            address farmer,
            address asset,
            uint256 unit,
            uint256 firstTarget,
            uint256 secondTarget,
            uint256 firstCapPerUnit,
            uint256 secondCapPerUnit,
            uint64 fundBy,
            uint64 dueAt,
            bytes32 termsHash,
            string memory purpose
        )
    {
        Loan storage loan = _loan(id);
        return (
            loan.farmer,
            loan.asset,
            loan.unit,
            loan.firstTarget,
            loan.secondTarget,
            loan.firstCapPerUnit,
            loan.secondCapPerUnit,
            loan.fundBy,
            loan.dueAt,
            loan.termsHash,
            loan.purpose
        );
    }

    /// @notice Fingerprint of the signed loan agreement. It is also part of the terms hash.
    function agreementHash(uint256 id) external view returns (bytes32) {
        return _loan(id).agreementHash;
    }

    function state(uint256 id)
        external
        view
        returns (Phase phase, uint256 firstFilled, uint256 secondFilled, uint256 repaid, uint256 firstPool, uint256 secondPool)
    {
        Loan storage loan = _loan(id);
        return (loan.phase, loan.firstFilled, loan.secondFilled, loan.repaid, loan.firstPool, loan.secondPool);
    }

    function _pools(Loan storage loan, uint256 collected)
        private
        view
        returns (uint256 firstPool, uint256 secondPool, uint256 surplus)
    {
        uint256 firstCap = loan.firstTarget * loan.firstCapPerUnit;
        uint256 secondCap = loan.secondTarget * loan.secondCapPerUnit;
        if (collected <= firstCap) {
            firstPool = collected;
        } else if (collected <= firstCap + secondCap) {
            firstPool = firstCap;
            secondPool = collected - firstCap;
        } else {
            firstPool = firstCap;
            secondPool = secondCap;
            surplus = collected - firstCap - secondCap;
        }
    }

    function _due(Loan storage loan) private view returns (uint256) {
        return loan.firstTarget * loan.firstCapPerUnit + loan.secondTarget * loan.secondCapPerUnit;
    }

    function _loan(uint256 id) private view returns (Loan storage loan) {
        loan = _loans[id];
        if (loan.farmer == address(0)) revert UnknownLoan();
    }

    function _pull(address asset, address from, uint256 amount) private {
        if (!IERC20(asset).transferFrom(from, address(this), amount)) revert TransferFailed();
    }

    function _push(address asset, address to, uint256 amount) private {
        if (!IERC20(asset).transfer(to, amount)) revert TransferFailed();
    }
}
